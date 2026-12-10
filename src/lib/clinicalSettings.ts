import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import {
  CLINICAL_SETTING_LABELS,
  ClinicalSettings,
  DEFAULT_CLINICAL_SETTINGS,
  sanitizeSettingsInput,
} from '@/lib/clinicalSettingsShared'

export * from '@/lib/clinicalSettingsShared'

type SettingsCacheEntry = {
  value: ClinicalSettings
  updatedAt: string | null
  updatedByName: string | null
  expiresAt: number
}

const CACHE_TTL_MS = 30_000
let cache: SettingsCacheEntry | null = null

function envDefaults(): ClinicalSettings {
  const envWa = String(process.env.NEXT_PUBLIC_CUIDA_AMOR_WHATSAPP || '').replace(/\D/g, '').slice(0, 15)
  return {
    ...DEFAULT_CLINICAL_SETTINGS,
    whatsappCentral: envWa,
  }
}

export function invalidateClinicalSettingsCache() {
  cache = null
}

export async function getClinicalSettingsWithMeta(): Promise<{
  settings: ClinicalSettings
  updatedAt: string | null
  updatedByName: string | null
}> {
  if (cache && cache.expiresAt > Date.now()) {
    return {
      settings: cache.value,
      updatedAt: cache.updatedAt,
      updatedByName: cache.updatedByName,
    }
  }

  await ensureAtendimentoClinicoTables()
  const rows = await prisma.$queryRaw<Array<{
    Chave: string
    Valor: string
    AtualizadoEm: Date | null
    AtualizadoPorNome: string | null
  }>>`
    SELECT cfg.Chave, cfg.Valor, cfg.AtualizadoEm, s.Usuario AS AtualizadoPorNome
    FROM AtendimentoClinicoConfiguracao cfg
    LEFT JOIN Senha s ON s.CodUsu = cfg.AtualizadoPor
  `

  const rawMap: Record<string, unknown> = {}
  let latestDate: Date | null = null
  let latestUser: string | null = null

  for (const row of rows) {
    const key = String(row.Chave || '').trim()
    if (!key) continue
    try {
      rawMap[key] = JSON.parse(row.Valor)
    } catch {
      rawMap[key] = row.Valor
    }
    if (row.AtualizadoEm && (!latestDate || row.AtualizadoEm > latestDate)) {
      latestDate = row.AtualizadoEm
      latestUser = row.AtualizadoPorNome ? String(row.AtualizadoPorNome).trim() : null
    }
  }

  const merged = sanitizeSettingsInput(rawMap as Partial<Record<keyof ClinicalSettings, unknown>>, envDefaults())
  const updatedAt = latestDate ? latestDate.toISOString() : null
  cache = {
    value: merged,
    updatedAt,
    updatedByName: latestUser,
    expiresAt: Date.now() + CACHE_TTL_MS,
  }

  return { settings: merged, updatedAt, updatedByName: latestUser }
}

export async function getClinicalSettings(): Promise<ClinicalSettings> {
  const { settings } = await getClinicalSettingsWithMeta()
  return settings
}

function formatAuditValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não'
  if (value === null || value === '') return 'Padrão'
  const text = String(value)
  return text.length > 48 ? `${text.slice(0, 45)}...` : text
}

export async function saveClinicalSettings(
  input: Partial<Record<keyof ClinicalSettings, unknown>>,
  actorUserId: number,
): Promise<{
  settings: ClinicalSettings
  changedKeys: Array<keyof ClinicalSettings>
  updatedAt: string
}> {
  await ensureAtendimentoClinicoTables()
  const { settings: current } = await getClinicalSettingsWithMeta()
  const next = sanitizeSettingsInput(input, current)

  const keys = Object.keys(DEFAULT_CLINICAL_SETTINGS) as Array<keyof ClinicalSettings>
  const changedKeys = keys.filter(key => current[key] !== next[key])

  const now = new Date()
  await prisma.$transaction(async tx => {
    for (const key of keys) {
      const serialized = JSON.stringify(next[key])
      await tx.$executeRaw`
        MERGE AtendimentoClinicoConfiguracao AS target
        USING (SELECT ${key} AS Chave) AS src
        ON target.Chave = src.Chave
        WHEN MATCHED THEN
          UPDATE SET Valor = ${serialized}, AtualizadoEm = SYSUTCDATETIME(), AtualizadoPor = ${actorUserId}
        WHEN NOT MATCHED THEN
          INSERT (Chave, Valor, AtualizadoEm, AtualizadoPor)
          VALUES (${key}, ${serialized}, SYSUTCDATETIME(), ${actorUserId});
      `
    }

    if (changedKeys.length > 0) {
      const summary = changedKeys
        .map(key => `${CLINICAL_SETTING_LABELS[key]}: ${formatAuditValue(current[key])} → ${formatAuditValue(next[key])}`)
        .join(' | ')
        .slice(0, 490)
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, Detalhes)
        VALUES (${actorUserId}, N'CONFIGURACAO_ATUALIZADA', N'CONFIGURACAO', N'GLOBAL', ${summary})
      `
    }
  })

  invalidateClinicalSettingsCache()
  return {
    settings: next,
    changedKeys,
    updatedAt: now.toISOString(),
  }
}
