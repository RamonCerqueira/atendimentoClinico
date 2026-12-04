import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@/generated/client'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { hasPrivilegedAccess, requireActiveClinicalAccess } from '@/lib/profileAccess'
import { brazilDayEndExclusiveUtc, brazilDayStartUtc } from '@/lib/visitScheduleRules'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  if (!hasPrivilegedAccess(request)) return NextResponse.json({ sucesso: false, mensagem: 'Auditoria disponível apenas para a administração' }, { status: 403 })
  try {
    await ensureAtendimentoClinicoTables()
    const params = request.nextUrl.searchParams
    const filters: Prisma.Sql[] = []
    const from = params.get('inicio') || ''
    const to = params.get('fim') || ''
    const profQuery = String(params.get('profissional') || '').trim().slice(0, 80)
    const patientQuery = String(params.get('idoso') || '').trim().slice(0, 80)
    const action = String(params.get('acao') || '').trim().slice(0, 60)
    const fromUtc = brazilDayStartUtc(from)
    const toUtc = brazilDayEndExclusiveUtc(to)
    if (fromUtc) filters.push(Prisma.sql`a.CriadoEm >= ${fromUtc}`)
    if (toUtc) filters.push(Prisma.sql`a.CriadoEm < ${toUtc}`)
    if (profQuery) {
      const numericProf = Number(profQuery.replace(/^#/, ''))
      const likeProf = `%${profQuery.replace(/[\[%_]/g, v => `[${v}]`)}%`
      filters.push(Number.isInteger(numericProf) && numericProf > 0
        ? Prisma.sql`(a.CodUsu = ${numericProf} OR s.Usuario LIKE ${likeProf})`
        : Prisma.sql`s.Usuario LIKE ${likeProf}`)
    }
    if (patientQuery) {
      const numericPat = Number(patientQuery.replace(/^#/, ''))
      const likePat = `%${patientQuery.replace(/[\[%_]/g, v => `[${v}]`)}%`
      filters.push(Number.isInteger(numericPat) && numericPat > 0
        ? Prisma.sql`(a.CodCli = ${numericPat} OR c.Cliente LIKE ${likePat} OR c.Razao LIKE ${likePat})`
        : Prisma.sql`(c.Cliente LIKE ${likePat} OR c.Razao LIKE ${likePat})`)
    }
    if (action) filters.push(Prisma.sql`a.Acao = ${action}`)
    const where = filters.length ? Prisma.sql`WHERE ${Prisma.join(filters, ' AND ')}` : Prisma.empty
    const [rows, actionRows] = await Promise.all([
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT TOP 500 CAST(a.AuditoriaId AS int) AS AuditoriaId, a.CodUsu, COALESCE(s.Usuario, CONCAT(N'Usuário ', a.CodUsu)) AS Profissional,
          a.Acao, a.Entidade, a.EntidadeId, a.CodCli, COALESCE(c.Cliente, c.Razao) AS NomePaciente,
          a.Detalhes, a.CriadoEm
        FROM AtendimentoClinicoAuditoria a
        LEFT JOIN Senha s ON s.CodUsu = a.CodUsu
        LEFT JOIN CLIENTEs c ON c.CodCli = a.CodCli
        ${where}
        ORDER BY a.CriadoEm DESC, a.AuditoriaId DESC
      `),
      prisma.$queryRaw<Array<{ Acao: string }>>`
        SELECT DISTINCT Acao FROM AtendimentoClinicoAuditoria WHERE Acao IS NOT NULL ORDER BY Acao ASC
      `,
    ])
    const serialized = rows.map(row => Object.fromEntries(
      Object.entries(row).map(([key, value]) => [key, typeof value === 'bigint' ? Number(value) : value])
    ))
    return NextResponse.json(
      { sucesso: true, registros: serialized, acoesDisponiveis: actionRows.map(r => r.Acao) },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    )
  } catch (error) {
    console.error('Falha ao carregar auditoria clínica', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar a auditoria clínica' }, { status: 500 })
  }
}
