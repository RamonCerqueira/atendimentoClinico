import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { requireActiveClinicalAccess } from '@/lib/profileAccess'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const ALLOWED_STATUS = new Set(['ATIVO', 'SUSPENSO', 'AJUSTADO'])

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    if (!Number.isInteger(codCli) || codCli < 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Paciente inválido.' }, { status: 400 })
    }
    const rows = await prisma.$queryRaw<Array<Record<string, any>>>`
      SELECT TOP 100 m.MedicamentoClinicoId, m.CodCli, m.EnfermeiraCodUsu,
        COALESCE(NULLIF(LTRIM(RTRIM(v.NomeCompleto)), ''), s.Usuario, CONCAT(N'Usuário ', m.EnfermeiraCodUsu)) AS Enfermeira,
        m.Nome, m.Dose, m.Via, m.Horarios, m.Motivo, m.Status, m.Observacao, m.CriadoEm, m.AtualizadoEm
      FROM AtendimentoClinicoMedicamento m
      LEFT JOIN Senha s ON s.CodUsu = m.EnfermeiraCodUsu
      LEFT JOIN AtendimentoClinicoAcessoVinculo v ON v.CodUsu = m.EnfermeiraCodUsu
      WHERE m.CodCli = ${codCli}
      ORDER BY CASE WHEN m.Status = N'SUSPENSO' THEN 1 ELSE 0 END, m.AtualizadoEm DESC
    `
    return NextResponse.json({ sucesso: true, medicamentos: rows }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao listar medicamentos clínicos', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar os medicamentos.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    const userId = Number(request.headers.get('x-user-id'))
    if (!Number.isInteger(codCli) || codCli < 1 || !Number.isInteger(userId) || userId < 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Paciente inválido.' }, { status: 400 })
    }
    let body: Record<string, any>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ sucesso: false, mensagem: 'Requisição inválida.' }, { status: 400 })
    }
    const nome = String(body.nome || '').trim().slice(0, 160)
    if (!nome) return NextResponse.json({ sucesso: false, mensagem: 'Informe o nome do medicamento.' }, { status: 400 })
    const dose = String(body.dose || '').trim().slice(0, 80) || null
    const via = String(body.via || '').trim().slice(0, 40) || null
    const horarios = String(body.horarios || '').trim().slice(0, 160) || null
    const motivo = String(body.motivo || '').trim().slice(0, 240) || null
    const observacao = String(body.observacao || '').trim().slice(0, 400) || null

    const patient = await prisma.$queryRaw<Array<{ CodCli: number }>>`SELECT TOP 1 CodCli FROM CLIENTEs WHERE CodCli = ${codCli}`
    if (!patient.length) return NextResponse.json({ sucesso: false, mensagem: 'Paciente não encontrado.' }, { status: 404 })

    const inserted = await prisma.$transaction(async tx => {
      const rows = await tx.$queryRaw<Array<Record<string, any>>>`
        INSERT INTO AtendimentoClinicoMedicamento (CodCli, EnfermeiraCodUsu, Nome, Dose, Via, Horarios, Motivo, Status, Observacao)
        OUTPUT INSERTED.*
        VALUES (${codCli}, ${userId}, ${nome}, ${dose}, ${via}, ${horarios}, ${motivo}, N'ATIVO', ${observacao})
      `
      const row = rows[0]!
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${userId}, N'MEDICAMENTO_CRIADO', N'MEDICAMENTO', ${String(row.MedicamentoClinicoId)}, ${codCli}, ${`${nome}${dose ? ` (${dose})` : ''}`.slice(0, 480)})
      `
      return row
    })
    return NextResponse.json({ sucesso: true, medicamento: inserted }, { status: 201 })
  } catch (error) {
    console.error('Falha ao registrar medicamento clínico', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível registrar o medicamento.' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    const userId = Number(request.headers.get('x-user-id'))
    let body: Record<string, any>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ sucesso: false, mensagem: 'Requisição inválida.' }, { status: 400 })
    }
    const medId = Number(body.medicamentoClinicoId)
    const status = String(body.status || '').trim().toUpperCase()
    if (!Number.isInteger(codCli) || codCli < 1 || !Number.isInteger(medId) || medId < 1 || !ALLOWED_STATUS.has(status)) {
      return NextResponse.json({ sucesso: false, mensagem: 'Dados inválidos para atualizar medicamento.' }, { status: 400 })
    }
    const dose = body.dose === undefined ? null : String(body.dose || '').trim().slice(0, 80) || null
    const horarios = body.horarios === undefined ? null : String(body.horarios || '').trim().slice(0, 160) || null
    const observacao = body.observacao === undefined ? null : String(body.observacao || '').trim().slice(0, 400) || null

    await prisma.$transaction(async tx => {
      await tx.$executeRaw`
        UPDATE AtendimentoClinicoMedicamento
        SET Status = ${status},
            Dose = COALESCE(${dose}, Dose),
            Horarios = COALESCE(${horarios}, Horarios),
            Observacao = COALESCE(${observacao}, Observacao),
            EnfermeiraCodUsu = ${userId},
            AtualizadoEm = SYSUTCDATETIME()
        WHERE MedicamentoClinicoId = ${medId} AND CodCli = ${codCli}
      `
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${userId}, N'MEDICAMENTO_ATUALIZADO', N'MEDICAMENTO', ${String(medId)}, ${codCli}, ${`Status atualizado para ${status}${observacao ? ` · ${observacao}` : ''}`.slice(0, 480)})
      `
    })
    return NextResponse.json({ sucesso: true })
  } catch (error) {
    console.error('Falha ao atualizar medicamento clínico', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível atualizar o medicamento.' }, { status: 500 })
  }
}
