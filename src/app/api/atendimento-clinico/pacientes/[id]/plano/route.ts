import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { hasScaleForPatientOnDate } from '@/lib/clinicalPatientEligibility'
import { requireActiveClinicalAccess } from '@/lib/profileAccess'

export const dynamic = 'force-dynamic'
export const revalidate = 0

async function patientExists(id: number) {
  if (!Number.isInteger(id) || id < 1) return false
  const patient = await prisma.$queryRaw<Array<{ CodCli: number }>>`SELECT TOP 1 CodCli FROM CLIENTEs WHERE CodCli = ${id}`
  return patient.length > 0
}

async function validateActivePatient(id: number) {
  return Boolean(await patientExists(id) && await hasScaleForPatientOnDate(id, new Date()))
}

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    if (!await patientExists(codCli)) return NextResponse.json({ sucesso: false, mensagem: 'Paciente não encontrado' }, { status: 404 })
    const rows = await prisma.$queryRaw<any[]>`
      SELECT TOP 10 p.PlanoId, p.CodCli, p.Objetivos, p.Cuidados, p.Riscos, p.Contatos, p.RotinaChecklist, p.RevisarEm, p.CriadoEm,
        COALESCE(NULLIF(LTRIM(RTRIM(v.NomeCompleto)), ''), s.Usuario) AS Enfermeira, v.Coren AS EnfermeiraCoren
      FROM AtendimentoClinicoPlanoCuidado p
      LEFT JOIN Senha s ON s.CodUsu = p.EnfermeiraCodUsu
      LEFT JOIN AtendimentoClinicoAcessoVinculo v ON v.CodUsu = p.EnfermeiraCodUsu
      WHERE p.CodCli = ${codCli}
      ORDER BY p.CriadoEm DESC, p.PlanoId DESC
    `
    await prisma.$executeRaw`
      INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, CodCli)
      VALUES (${Number(request.headers.get('x-user-id'))}, N'PLANO_CONSULTADO', N'PLANO_CUIDADO', ${codCli})
    `
    return NextResponse.json({ sucesso: true, plano: rows[0] || null, versoes: rows }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao carregar plano de cuidado', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar o plano de cuidado' }, { status: 500 })
  }
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    const codUsu = Number(request.headers.get('x-user-id'))
    if (!Number.isInteger(codUsu) || codUsu < 1 || !await validateActivePatient(codCli)) {
      return NextResponse.json({ sucesso: false, mensagem: 'Paciente sem escala ativa ou profissional inválido' }, { status: 400 })
    }
    let body: Record<string, any>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ sucesso: false, mensagem: 'Requisição inválida.' }, { status: 400 })
    }
    const field = (key: string, max: number) => String(body[key] ?? '').trim().slice(0, max) || null
    const reviewDate = body.revisarEm ? new Date(`${String(body.revisarEm).slice(0, 10)}T12:00:00`) : null
    if (body.revisarEm && (!reviewDate || !Number.isFinite(reviewDate.getTime()))) {
      return NextResponse.json({ sucesso: false, mensagem: 'Data de revisão inválida' }, { status: 400 })
    }
    const rotinaChecklist = body.rotinaChecklist && typeof body.rotinaChecklist === 'object'
      ? JSON.stringify(body.rotinaChecklist).slice(0, 8000)
      : null
    const plano = await prisma.$transaction(async tx => {
      const rows = await tx.$queryRaw<any[]>`
        INSERT INTO AtendimentoClinicoPlanoCuidado
          (CodCli, EnfermeiraCodUsu, Objetivos, Cuidados, Riscos, Contatos, RotinaChecklist, RevisarEm)
        OUTPUT INSERTED.PlanoId, INSERTED.CodCli, INSERTED.Objetivos, INSERTED.Cuidados,
          INSERTED.Riscos, INSERTED.Contatos, INSERTED.RotinaChecklist, INSERTED.RevisarEm, INSERTED.CriadoEm
        VALUES (${codCli}, ${codUsu}, ${field('objetivos', 8000)}, ${field('cuidados', 12000)},
          ${field('riscos', 8000)}, ${field('contatos', 4000)}, ${rotinaChecklist}, ${reviewDate})
      `
      const inserted = rows[0]!
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${codUsu}, N'PLANO_CRIADO', N'PLANO_CUIDADO', ${String(inserted.PlanoId)}, ${codCli}, N'Nova versão do plano de cuidado')
      `
      return inserted
    })
    return NextResponse.json({ sucesso: true, plano }, { status: 201 })
  } catch (error) {
    console.error('Falha ao salvar plano de cuidado', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível salvar o plano de cuidado' }, { status: 500 })
  }
}
