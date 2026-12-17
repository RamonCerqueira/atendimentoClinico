import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { hasPrivilegedAccess, requireActiveClinicalAccess } from '@/lib/profileAccess'
import { brazilDateKey } from '@/lib/clinicalPatientEligibility'
import { isVisitOverdue } from '@/lib/visitScheduleRules'
import { getClinicalSettings } from '@/lib/clinicalSettings'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied

  try {
    await ensureAtendimentoClinicoTables()
    const settings = await getClinicalSettings()
    const planAlertDays = settings.alertaRevisaoPlanoDias
    const scaleAlertDaysExclusive = settings.alertaFimEscalaDias + 1
    const upcomingHours = settings.alertaProximasVisitasHoras
    const userId = Number(request.headers.get('x-user-id'))
    const isAdmin = hasPrivilegedAccess(request)
    const today = brazilDateKey(new Date())!
    const visitsPromise = prisma.$queryRaw<Array<Record<string, any>>>`
      SELECT v.VisitaId, v.CodCli, COALESCE(c.Cliente, c.Razao) AS NomePaciente,
        v.DataHora, v.Status, v.EnfermeiraCodUsu, s.Usuario AS Enfermeira,
        v.RespostaCliente, v.RespostaClienteEm, v.MotivoStatus,
        e.EvolucaoId
      FROM AtendimentoClinicoVisita v
      LEFT JOIN CLIENTEs c ON c.CodCli = v.CodCli
      LEFT JOIN Senha s ON s.CodUsu = v.EnfermeiraCodUsu
      OUTER APPLY (
        SELECT TOP 1 EvolucaoId FROM AtendimentoClinicoEvolucao ev
        WHERE ev.VisitaId = v.VisitaId AND ev.ExcluidoEm IS NULL ORDER BY ev.DataHora DESC
      ) e
      WHERE v.ExcluidoEm IS NULL
        AND (${isAdmin ? 1 : 0} = 1 OR v.EnfermeiraCodUsu = ${userId})
        AND (
          (v.Status IN (N'PENDENTE', N'CONFIRMADA', N'EM_ATENDIMENTO')
            AND v.DataHora >= DATEADD(day, -30, SYSUTCDATETIME())
            AND v.DataHora < DATEADD(day, 30, SYSUTCDATETIME()))
          OR (v.Status = N'CANCELADA' AND v.RespostaCliente = N'REJEITADA'
            AND v.RespostaClienteEm >= DATEADD(day, -7, SYSUTCDATETIME()))
        )
      ORDER BY v.DataHora ASC
    `

    const planReviewsPromise = prisma.$queryRaw<Array<Record<string, any>>>`
      SELECT p.CodCli, p.RevisarEm, COALESCE(c.Cliente, c.Razao) AS NomePaciente,
        s.Usuario AS Enfermeira
      FROM AtendimentoClinicoPlanoCuidado p
      INNER JOIN (
        SELECT CodCli, MAX(PlanoId) AS PlanoId
        FROM AtendimentoClinicoPlanoCuidado GROUP BY CodCli
      ) latest ON latest.PlanoId = p.PlanoId
      LEFT JOIN CLIENTEs c ON c.CodCli = p.CodCli
      LEFT JOIN Senha s ON s.CodUsu = p.EnfermeiraCodUsu
      WHERE p.RevisarEm IS NOT NULL
        AND p.RevisarEm <= DATEADD(day, ${planAlertDays}, CAST(SYSUTCDATETIME() AS date))
        AND (${isAdmin ? 1 : 0} = 1 OR EXISTS (
          SELECT 1 FROM AtendimentoClinicoVisita v
          WHERE v.CodCli = p.CodCli AND v.EnfermeiraCodUsu = ${userId}
            AND v.ExcluidoEm IS NULL
            AND v.Status NOT IN (N'REALIZADA', N'CANCELADA')
        ))
      ORDER BY p.RevisarEm ASC
    `

    const openIncidentsPromise = prisma.$queryRaw<Array<Record<string, any>>>`
      SELECT TOP 100 i.IntercorrenciaId, i.CodCli, COALESCE(c.Cliente,c.Razao) AS NomePaciente,
        s.Usuario AS Enfermeira, i.Categoria, i.Gravidade, i.Status, i.DataHora
      FROM AtendimentoClinicoIntercorrencia i
      LEFT JOIN CLIENTEs c ON c.CodCli=i.CodCli
      LEFT JOIN Senha s ON s.CodUsu=i.EnfermeiraCodUsu
      WHERE i.ExcluidoEm IS NULL AND i.Status<>N'RESOLVIDA' AND (${isAdmin ? 1 : 0}=1 OR i.EnfermeiraCodUsu=${userId})
      ORDER BY CASE i.Gravidade WHEN N'CRITICA' THEN 0 WHEN N'ALTA' THEN 1 WHEN N'MODERADA' THEN 2 ELSE 3 END, i.DataHora DESC
    `

    const savedDraftsPromise = prisma.$queryRaw<Array<Record<string, any>>>`
      SELECT TOP 100 r.RascunhoId, r.CodCli, r.VisitaId, r.EnfermeiraCodUsu, r.AtualizadoEm,
        COALESCE(c.Cliente,c.Razao) AS NomePaciente, s.Usuario AS Enfermeira,
        v.Status AS VisitaStatus, v.DataHora AS VisitaDataHora
      FROM AtendimentoClinicoRascunho r
      LEFT JOIN CLIENTEs c ON c.CodCli=r.CodCli
      LEFT JOIN Senha s ON s.CodUsu=r.EnfermeiraCodUsu
      LEFT JOIN AtendimentoClinicoVisita v ON v.VisitaId=r.VisitaId
      WHERE (${isAdmin ? 1 : 0}=1 OR r.EnfermeiraCodUsu=${userId})
        AND (r.VisitaId IS NULL OR (v.ExcluidoEm IS NULL AND (v.Status IS NULL OR v.Status NOT IN (N'REALIZADA', N'CANCELADA', N'NAO_REALIZADA'))))
      ORDER BY r.AtualizadoEm DESC
    `

    const endingScalesPromise = prisma.$queryRaw<Array<Record<string, any>>>`
      ;WITH UltimosPlantoes AS (
        SELECT sh.Pedido, MAX(CAST(sh.Data AS date)) AS UltimoPlantao
        FROM Servico1 sh
        INNER JOIN Servico svInvalid ON svInvalid.Pedido = sh.Pedido AND svInvalid.DataSaida < svInvalid.DataInicio
        WHERE sh.Deletar IS NULL OR sh.Deletar <> N'S'
        GROUP BY sh.Pedido
      ), EscalasComFimProximo AS (
        SELECT sv.Pedido, sv.CodCli, sv.CodCli1, sv.Responsavel,
          CASE WHEN sv.DataSaida < sv.DataInicio THEN up.UltimoPlantao ELSE CAST(sv.DataSaida AS date) END AS DataFim
        FROM Servico sv
        LEFT JOIN UltimosPlantoes up ON up.Pedido = sv.Pedido
        WHERE sv.DataInicio IS NOT NULL
          AND sv.DataInicio < DATEADD(day, 1, CAST(${today} AS date))
          AND (sv.Status IS NULL OR LTRIM(RTRIM(sv.Status)) IN (N'', N'ATIVO', N'ATIVA'))
          AND (COALESCE(sv.CodInd, 0) > 0 OR COALESCE(sv.CodInd2, 0) > 0 OR COALESCE(sv.CodInd3, 0) > 0
            OR EXISTS (SELECT 1 FROM Servico1 sh WHERE sh.Pedido = sv.Pedido
              AND (sh.Deletar IS NULL OR sh.Deletar <> N'S')
              AND (COALESCE(sh.CodInd, 0) > 0 OR COALESCE(sh.CodInd2, 0) > 0 OR COALESCE(sh.CodInd3, 0) > 0)))
          AND ((sv.DataSaida >= CAST(${today} AS date) AND sv.DataSaida < DATEADD(day, ${scaleAlertDaysExclusive}, CAST(${today} AS date)))
            OR (sv.DataSaida < sv.DataInicio AND up.UltimoPlantao >= CAST(${today} AS date)
              AND up.UltimoPlantao < DATEADD(day, ${scaleAlertDaysExclusive}, CAST(${today} AS date))))
      )
      SELECT TOP 100 c.CodCli, COALESCE(c.Cliente, c.Razao) AS NomePaciente, c.Bairro, c.Cidade,
        escala.Pedido, CONVERT(varchar(10), escala.DataFim, 23) AS DataFim, escala.Responsavel
      FROM EscalasComFimProximo escala
      INNER JOIN CLIENTEs c ON escala.CodCli = c.CodCli OR escala.CodCli = c.CodCli1 OR (c.CodCli1 IS NOT NULL AND c.CodCli1 > 0 AND escala.CodCli1 = c.CodCli1)
      INNER JOIN Segmento seg ON seg.CodSeg = c.CodSeg
      WHERE (UPPER(seg.Segmento) LIKE N'%PACIENTE%' OR UPPER(seg.Segmento) LIKE N'%IDOSO%' OR c.CodSeg = 2)
        AND (c.Situacao IS NULL OR LTRIM(RTRIM(c.Situacao)) IN (N'', N'A')) AND c.InativoDesde IS NULL
      ORDER BY escala.DataFim ASC
    `

    const [visits, planReviews, openIncidents, savedDrafts, endingScales] = await Promise.all([
      visitsPromise, planReviewsPromise, openIncidentsPromise, savedDraftsPromise, endingScalesPromise,
    ])

    const now = Date.now()
    const upcomingLimit = now + upcomingHours * 60 * 60 * 1000
    const rawNotifications = visits.flatMap(visit => {
      const timestamp = new Date(visit.DataHora).getTime()
      const date = new Date(visit.DataHora)
      const common = {
        visitId: Number(visit.VisitaId),
        patientId: Number(visit.CodCli),
        patientName: visit.NomePaciente || `Paciente ${visit.CodCli}`,
        nurseName: visit.Enfermeira || 'Equipe clínica',
        dataHora: visit.DataHora,
        date: brazilDateKey(date) || date.toISOString().slice(0, 10),
      }
      if (visit.Status === 'CANCELADA' && visit.RespostaCliente === 'REJEITADA') {
        return [{
          ...common,
          id: `client-reject-${visit.VisitaId}`,
          type: 'client_request',
          title: 'Visita recusada pelo cliente',
          detail: visit.MotivoStatus
            ? `Cliente recusou pelo WhatsApp: ${visit.MotivoStatus}. Avalie remarcar na agenda.`
            : 'Cliente informou pelo link que não poderá receber. Avalie remarcar na agenda.',
        }]
      }
      if (visit.Status === 'CONFIRMADA' && visit.RespostaCliente === 'SOLICITOU_ALTERACAO') {
        return [{
          ...common,
          id: `client-change-${visit.VisitaId}`,
          type: 'client_request',
          title: 'Solicitação de remarcação / cancelamento',
          detail: visit.MotivoStatus
            ? `Cliente solicitou alteração após confirmar: ${visit.MotivoStatus}. Faça o cancelamento ou remarcação na agenda.`
            : 'Cliente pediu remarcação ou cancelamento pelo link. A visita segue confirmada até ação manual na agenda.',
        }]
      }
      if (isVisitOverdue(String(visit.Status), date, new Date(now))) {
        return [{
          ...common,
          id: `overdue-${visit.VisitaId}`,
          type: 'overdue',
          title: 'Visita não realizada na data',
          detail: 'A data agendada já passou. Regularize na agenda: remarcar, marcar como não realizada ou cancelar.',
        }]
      }
      if (visit.Status === 'PENDENTE') return [{ ...common, id: `pending-${visit.VisitaId}`, type: 'confirmation', title: 'Visita aguardando confirmação', detail: 'Confirme ou reorganize esta visita.' }]
      if (visit.Status === 'CONFIRMADA' && timestamp < now && !visit.EvolucaoId) return [{ ...common, id: `evolution-${visit.VisitaId}`, type: 'evolution', title: 'Evolução clínica pendente', detail: 'A visita passou do horário e ainda não tem evolução registrada.' }]
      if (visit.Status === 'CONFIRMADA' && timestamp >= now && timestamp <= upcomingLimit) return [{ ...common, id: `upcoming-${visit.VisitaId}`, type: 'upcoming', title: `Visita nas próximas ${upcomingHours}h`, detail: 'Confira o horário e os dados do paciente.' }]
      return []
    }).concat(planReviews.map(plan => {
      const reviewDate = new Date(plan.RevisarEm).toISOString().slice(0, 10)
      const overdue = reviewDate < today
      return {
        id: `care-plan-${plan.CodCli}-${reviewDate}`, visitId: 0, patientId: Number(plan.CodCli),
        patientName: plan.NomePaciente || `Paciente ${plan.CodCli}`, nurseName: plan.Enfermeira || 'Equipe clínica',
        dataHora: plan.RevisarEm, date: reviewDate, type: 'careplan',
        title: overdue ? 'Plano de cuidado precisa de revisão' : 'Revisão do plano de cuidado próxima',
        detail: overdue ? 'Atualize as orientações e os riscos registrados para este paciente.' : 'Confira se os objetivos, cuidados e sinais de alerta continuam atuais.',
      }
    })).concat(openIncidents.map(incident => ({
      id: `incident-${incident.IntercorrenciaId}`, visitId: Number(incident.VisitaId || 0), patientId: Number(incident.CodCli),
      patientName: incident.NomePaciente || `Paciente ${incident.CodCli}`, nurseName: incident.Enfermeira || 'Equipe clínica',
      dataHora: incident.DataHora, date: brazilDateKey(incident.DataHora) || new Date(incident.DataHora).toISOString().slice(0, 10),
      type: 'incident', title: `Intercorrência ${String(incident.Gravidade || '').toLowerCase()}`,
      detail: `${incident.Categoria} · ${incident.Status.replaceAll('_', ' ')}`,
    }))).concat(savedDrafts.map(draft => {
      const linkedOverdue = Boolean(draft.VisitaId && draft.VisitaStatus && draft.VisitaDataHora && isVisitOverdue(String(draft.VisitaStatus), draft.VisitaDataHora, new Date(now)))
      return {
        id: `draft-${draft.RascunhoId}`, visitId: Number(draft.VisitaId || 0), patientId: Number(draft.CodCli),
        nurseId: Number(draft.EnfermeiraCodUsu || 0),
        patientName: draft.NomePaciente || `Paciente ${draft.CodCli}`, nurseName: draft.Enfermeira || 'Equipe clínica',
        dataHora: linkedOverdue ? draft.VisitaDataHora : draft.AtualizadoEm,
        date: brazilDateKey(linkedOverdue ? draft.VisitaDataHora : draft.AtualizadoEm) || new Date(draft.AtualizadoEm).toISOString().slice(0, 10),
        type: 'draft',
        overdueVisit: linkedOverdue,
        title: linkedOverdue ? 'Rascunho de visita de data anterior' : 'Evolução salva como rascunho',
        detail: linkedOverdue
          ? 'A visita vinculada é de uma data anterior. Regularize o agendamento na agenda antes de registrar nova evolução.'
          : 'Retome e finalize o registro clínico protegido.',
      }
    })).concat(endingScales.map(scale => ({
      id: `scale-${scale.Pedido}-${scale.CodCli}`, visitId: 0, patientId: Number(scale.CodCli),
      patientName: scale.NomePaciente || `Paciente ${scale.CodCli}`, nurseName: scale.Responsavel || 'Equipe clínica',
      dataHora: `${scale.DataFim}T12:00:00`, date: String(scale.DataFim).slice(0, 10),
      type: 'scale', title: 'Escala próxima do encerramento', detail: `A escala termina em ${new Date(`${String(scale.DataFim).slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR')}. Confirme a continuidade do atendimento.`,
    })))

    const priorityMap: Record<string, number> = {
      client_request: 0,
      overdue: 1,
      incident: 2,
      evolution: 3,
      draft: 4,
      scale: 5,
      confirmation: 6,
      careplan: 7,
      upcoming: 8,
    }

    // Unifica pendências da mesma visita (ou rascunho/alerta do mesmo paciente na mesma data) em 1 card consolidado
    const grouped = new Map<string, Array<Record<string, any>>>()
    const visitGroupKeyByPatient = new Map<number, string>()

    for (const item of rawNotifications) {
      if (Number(item.visitId) > 0 && ['overdue', 'client_request', 'evolution', 'confirmation', 'upcoming'].includes(String(item.type))) {
        const key = `visit:${item.visitId}`
        if (!visitGroupKeyByPatient.has(Number(item.patientId))) {
          visitGroupKeyByPatient.set(Number(item.patientId), key)
        }
      }
    }

    for (const item of rawNotifications) {
      let key: string
      if (Number(item.visitId) > 0) {
        key = `visit:${item.visitId}`
      } else if (item.type === 'draft' && visitGroupKeyByPatient.has(Number(item.patientId))) {
        key = visitGroupKeyByPatient.get(Number(item.patientId))!
      } else if (['draft', 'evolution', 'overdue', 'confirmation', 'client_request'].includes(String(item.type))) {
        key = `patient:${item.patientId}:${item.date}`
      } else {
        key = String(item.id)
      }
      grouped.set(key, [...(grouped.get(key) || []), item])
    }

    const notifications = Array.from(grouped.values()).map(group => {
      const sorted = [...group].sort(
        (a, b) => (priorityMap[String(a.type)] ?? 99) - (priorityMap[String(b.type)] ?? 99),
      )
      const primary = sorted[0]!
      const uniqueTypes = Array.from(new Set(sorted.map(entry => String(entry.type))))
      const motivos = sorted.map(entry => ({
        id: String(entry.id),
        type: String(entry.type),
        title: String(entry.title),
        detail: String(entry.detail),
        dataHora: entry.dataHora,
      }))
      return {
        ...primary,
        overdueVisit: sorted.some(entry => Boolean(entry.overdueVisit) || entry.type === 'overdue'),
        types: uniqueTypes,
        motivos,
      }
    })

    return NextResponse.json({ sucesso: true, notificacoes: notifications }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao carregar notificações clínicas', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar as notificações' }, { status: 500 })
  }
}
