import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { isOtavio } from '@/lib/auth'

export type ActiveAccessSnapshot = {
  exists: boolean
  active: boolean
  privileged: boolean
  atendimentoClinico: boolean
  podeExcluir: boolean
  isOtavio: boolean
  perfil: string
  checkedAt: number
}

const TTL_MS = 30_000
const cache = new Map<number, ActiveAccessSnapshot>()

export function invalidateClinicalAccessCache(codUsu?: number) {
  if (codUsu !== undefined) {
    cache.delete(Number(codUsu))
  } else {
    cache.clear()
  }
}

export async function getActiveClinicalAccess(codUsu: number, forceRefresh = false): Promise<ActiveAccessSnapshot> {
  const id = Number(codUsu)
  if (!Number.isInteger(id) || id < 1) {
    return { exists: false, active: false, privileged: false, atendimentoClinico: false, podeExcluir: false, isOtavio: false, perfil: '', checkedAt: Date.now() }
  }
  const now = Date.now()
  if (!forceRefresh) {
    const cached = cache.get(id)
    if (cached && now - cached.checkedAt < TTL_MS) return cached
  }

  await ensureAtendimentoClinicoTables()
  const rows = await prisma.$queryRaw<Array<{
    CodUsu: number
    Perfil: string | null
    Op106: string | null
    AtendimentoClinico: boolean | null
    AtendimentoClinicoExcluir: boolean | null
  }>>`
    SELECT TOP 1 CodUsu, Perfil, Op106, AtendimentoClinico, AtendimentoClinicoExcluir
    FROM dbo.Senha
    WHERE CodUsu = ${id}
  `

  const row = rows[0]
  if (!row) {
    const empty: ActiveAccessSnapshot = {
      exists: false,
      active: false,
      privileged: false,
      atendimentoClinico: false,
      podeExcluir: false,
      isOtavio: false,
      perfil: '',
      checkedAt: now,
    }
    cache.set(id, empty)
    return empty
  }

  const perfil = String(row.Perfil ?? '').trim()
  const otavioUser = isOtavio({ id })
  const privileged = perfil === '3' || otavioUser
  const atendimentoClinico = row.AtendimentoClinico === true || String(row.Op106 ?? '').trim().toUpperCase() === 'X'
  const podeExcluir = otavioUser || row.AtendimentoClinicoExcluir === true
  const snapshot: ActiveAccessSnapshot = {
    exists: true,
    active: privileged || atendimentoClinico,
    privileged,
    atendimentoClinico,
    podeExcluir,
    isOtavio: otavioUser,
    perfil,
    checkedAt: now,
  }
  cache.set(id, snapshot)
  return snapshot
}
