import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { hasPrivilegedAccess, requireActiveClinicalAccess } from '@/lib/profileAccess'
import { isVisitOverdue } from '@/lib/visitScheduleRules'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    if (!Number.isInteger(codCli) || codCli < 1) return NextResponse.json({ sucesso: false, mensagem: 'Paciente inválido' }, { status: 400 })
    const rows = await prisma.$queryRaw<any[]>`
      SELECT TOP 150 e.*, s.Usuario AS Enfermeira, sEdit.Usuario AS AtualizadoPorNome
      FROM AtendimentoClinicoEvolucao e
      LEFT JOIN Senha s ON s.CodUsu = e.EnfermeiraCodUsu
      LEFT JOIN Senha sEdit ON sEdit.CodUsu = e.AtualizadoPor
      WHERE e.CodCli = ${codCli} AND e.ExcluidoEm IS NULL
      ORDER BY e.DataHora DESC, e.EvolucaoId DESC
    `
    await prisma.$executeRaw`
      INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, CodCli)
      VALUES (${Number(request.headers.get('x-user-id'))}, N'PRONTUARIO_CONSULTADO', N'EVOLUCOES', ${codCli})
    `
    return NextResponse.json({ sucesso: true, evolucoes: rows }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao carregar histórico clínico', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar o histórico clínico' }, { status: 500 })
  }
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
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
    if (!Number.isInteger(codCli) || codCli < 1 || !Number.isInteger(userId) || userId < 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Paciente ou profissional inválido' }, { status: 400 })
    }
    const patient = await prisma.$queryRaw<Array<{ CodCli: number }>>`SELECT TOP 1 CodCli FROM CLIENTEs WHERE CodCli = ${codCli}`
    if (!patient.length) return NextResponse.json({ sucesso: false, mensagem: 'Paciente não encontrado' }, { status: 404 })
    const value = (key: string, max = 2000) => String(body[key] ?? '').trim().slice(0, max) || null
    const lista = (key: string, maxChars: number) => {
      const items = Array.isArray(body[key])
        ? body[key].map((item: unknown) => String(item ?? '').trim().slice(0, 60)).filter(Boolean).slice(0, 20)
        : []
      const serialized = JSON.stringify(items)
      return serialized.length <= maxChars ? serialized : JSON.stringify(items.slice(0, 5))
    }
    const rating = (key: string) => Number.isInteger(body[key]) && body[key] >= 1 && body[key] <= 5 ? Number(body[key]) : null

    const pa = value('pa', 30)
    const spo2 = value('spo2', 20)
    const fc = value('fc', 20)
    const temperatura = value('temperatura', 20)
    const fr = value('fr', 20)
    const hgt = value('hgt', 20)
    const consciencia = value('consciencia', 30)
    const condicaoGeral = value('condicaoGeral', 30)
    const observacoes = value('observacoes', 4000)
    const lesoes = value('lesoes', 2000)
    const satisfacao = value('satisfacao', 2000)
    const peleJson = lista('pele', 480)
    const curativosJson = lista('curativos', 280)

    const hasClinicalContent = Boolean(
      pa || spo2 || fc || temperatura || fr || hgt || consciencia || condicaoGeral || observacoes || lesoes || satisfacao || peleJson !== '[]' || curativosJson !== '[]',
    )
    if (!hasClinicalContent) {
      return NextResponse.json(
        { sucesso: false, mensagem: 'Preencha ao menos um dado clínico (sinais vitais, avaliação ou observações) antes de salvar a evolução.' },
        { status: 400 },
      )
    }

    const explicitVisitId = body.visitaId !== null && body.visitaId !== undefined && body.visitaId !== '' ? Number(body.visitaId) : Number.NaN
    const isAdmin = hasPrivilegedAccess(request)

    const outcome = await prisma.$transaction(async tx => {
      let resolvedVisitId = Number.isInteger(explicitVisitId) && explicitVisitId > 0 ? explicitVisitId : Number.NaN

      if (Number.isInteger(resolvedVisitId)) {
        const visitRows = await tx.$queryRaw<Array<{ VisitaId: number; EnfermeiraCodUsu: number; Status: string; DataHora: Date }>>`
          SELECT TOP 1 VisitaId, EnfermeiraCodUsu, Status, DataHora
          FROM AtendimentoClinicoVisita WITH (UPDLOCK, HOLDLOCK)
          WHERE VisitaId = ${resolvedVisitId} AND CodCli = ${codCli} AND ExcluidoEm IS NULL
        `
        if (!visitRows.length) return { errorStatus: 400, errorMessage: 'A visita selecionada não corresponde a este paciente' }
        const visitRow = visitRows[0]!
        if (!isAdmin && Number(visitRow.EnfermeiraCodUsu) !== userId) {
          return { errorStatus: 403, errorMessage: 'Você só pode registrar evolução nas suas próprias visitas' }
        }
        if (isVisitOverdue(String(visitRow.Status), visitRow.DataHora)) {
          return { errorStatus: 400, errorMessage: 'Esta visita é de uma data anterior. Remarque, marque como não realizada ou cancele o agendamento antes de registrar.' }
        }
        if (!['CONFIRMADA', 'EM_ATENDIMENTO'].includes(String(visitRow.Status))) {
          return { errorStatus: 400, errorMessage: 'A visita precisa estar confirmada ou em atendimento' }
        }
      } else {
        // Auto-vincula se houver visita aberta hoje (não vencida) para este paciente
        const todayOpen = await tx.$queryRaw<Array<{ VisitaId: number; EnfermeiraCodUsu: number; Status: string; DataHora: Date }>>`
          SELECT TOP 1 VisitaId, EnfermeiraCodUsu, Status, DataHora
          FROM AtendimentoClinicoVisita WITH (UPDLOCK, HOLDLOCK)
          WHERE CodCli = ${codCli}
            AND ExcluidoEm IS NULL
            AND Status IN (N'PENDENTE', N'CONFIRMADA', N'EM_ATENDIMENTO')
            AND CAST(DATEADD(hour, -3, DataHora) AS date) = CAST(DATEADD(hour, -3, SYSUTCDATETIME()) AS date)
            AND (${isAdmin ? 1 : 0} = 1 OR EnfermeiraCodUsu = ${userId})
          ORDER BY CASE WHEN EnfermeiraCodUsu = ${userId} THEN 0 ELSE 1 END,
            CASE Status WHEN N'EM_ATENDIMENTO' THEN 0 WHEN N'CONFIRMADA' THEN 1 ELSE 2 END,
            DataHora ASC
        `
        if (todayOpen.length) {
          resolvedVisitId = Number(todayOpen[0]!.VisitaId)
        }
      }

      const rows = await tx.$queryRaw<any[]>`
        INSERT INTO AtendimentoClinicoEvolucao
          (CodCli, EnfermeiraCodUsu, VisitaId, DataHora, PressaoArterial, Spo2,
           FrequenciaCardiaca, Temperatura, FrequenciaRespiratoria, Hgt, Consciencia,
           CondicaoGeral, Pele, Observacoes, PossuiLpp, LocalizacaoLpp, GrauLpp,
           Curativos, Lesoes, Satisfacao, SatisfacaoMonitoramentoSemana,
           SatisfacaoMonitoramentoFimSemana, SatisfacaoEquipeManha, SatisfacaoEquipeTarde,
           SatisfacaoMonitoramentoComunicacao, SatisfacaoSuporteEnfermagem,
           SatisfacaoCuidadoresDia, SatisfacaoCuidadoresNoite)
        OUTPUT INSERTED.EvolucaoId, INSERTED.CodCli, INSERTED.EnfermeiraCodUsu, INSERTED.VisitaId, INSERTED.DataHora
        VALUES (${codCli}, ${userId}, ${Number.isInteger(resolvedVisitId) ? resolvedVisitId : null},
          SYSUTCDATETIME(), ${pa}, ${spo2}, ${fc},
          ${temperatura}, ${fr}, ${hgt},
          ${consciencia}, ${condicaoGeral}, ${peleJson},
          ${observacoes}, ${value('lpp', 10)}, ${value('localizacaoLpp', 300)},
          ${value('grauLpp', 50)}, ${curativosJson}, ${lesoes}, ${satisfacao},
          ${rating('satisfacaoMonitoramentoSemana')}, ${rating('satisfacaoMonitoramentoFimSemana')},
          ${rating('satisfacaoEquipeManha')}, ${rating('satisfacaoEquipeTarde')},
          ${rating('satisfacaoMonitoramentoComunicacao')}, ${rating('satisfacaoSuporteEnfermagem')},
          ${rating('satisfacaoCuidadoresDia')}, ${rating('satisfacaoCuidadoresNoite')})
      `
      if (Number.isInteger(resolvedVisitId)) {
        await tx.$executeRaw`
          UPDATE AtendimentoClinicoVisita
          SET Status = N'REALIZADA', FinalizadoEm = SYSUTCDATETIME(), MotivoStatus = NULL
          WHERE VisitaId = ${resolvedVisitId} AND CodCli = ${codCli} AND ExcluidoEm IS NULL
        `
      }
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli)
        VALUES (${userId}, N'EVOLUCAO_CRIADA', N'EVOLUCAO', ${String(rows[0].EvolucaoId)}, ${codCli})
      `
      if (Number.isInteger(resolvedVisitId)) {
        await tx.$executeRaw`
          INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli)
          VALUES (${userId}, N'VISITA_FINALIZADA', N'VISITA', ${String(resolvedVisitId)}, ${codCli})
        `
        await tx.$executeRaw`
          DELETE FROM AtendimentoClinicoRascunho
          WHERE CodCli = ${codCli} AND EnfermeiraCodUsu = ${userId} AND (VisitaId = ${resolvedVisitId} OR VisitaId IS NULL)
        `
      } else {
        await tx.$executeRaw`
          DELETE FROM AtendimentoClinicoRascunho
          WHERE CodCli = ${codCli} AND EnfermeiraCodUsu = ${userId} AND VisitaId IS NULL
        `
      }
      return { errorStatus: 0, evolucao: rows[0] }
    }, { isolationLevel: 'Serializable' })

    if (outcome.errorStatus) {
      return NextResponse.json({ sucesso: false, mensagem: outcome.errorMessage }, { status: outcome.errorStatus })
    }
    return NextResponse.json({ sucesso: true, evolucao: outcome.evolucao }, { status: 201 })
  } catch (error) {
    console.error('Falha ao salvar evolução clínica', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível salvar a evolução clínica' }, { status: 500 })
  }
}
