import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@/generated/client'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { hasPrivilegedAccess, requireActiveClinicalAccess } from '@/lib/profileAccess'
import { brazilDayEndExclusiveUtc, brazilDayStartUtc, getEffectiveVisitStatus, getVisitStatusLabel, isVisitMissedOrOverdue, isVisitOverdue } from '@/lib/visitScheduleRules'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const ratingFields = [
  'SatisfacaoMonitoramentoComunicacao',
  'SatisfacaoSuporteEnfermagem',
  'SatisfacaoCuidadoresDia',
  'SatisfacaoCuidadoresNoite',
] as const
const legacyRatingFields = [
  'SatisfacaoMonitoramentoSemana',
  'SatisfacaoMonitoramentoFimSemana',
  'SatisfacaoEquipeManha',
  'SatisfacaoEquipeTarde',
] as const

export async function GET(request: NextRequest) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  if (!hasPrivilegedAccess(request)) {
    return NextResponse.json({ sucesso: false, mensagem: 'Relatórios disponíveis apenas para a administração' }, { status: 403 })
  }

  try {
    await ensureAtendimentoClinicoTables()
    const params = request.nextUrl.searchParams
    const filters: Prisma.Sql[] = [Prisma.sql`v.ExcluidoEm IS NULL`]
    const dateFrom = params.get('dataInicio')
    const dateTo = params.get('dataFim')
    const nurseId = Number(params.get('enfermeira'))
    const patientId = Number(params.get('idoso'))
    const patientSearch = String(params.get('buscaIdoso') || '').trim().slice(0, 100)
    const ageMinValue = params.get('idadeMin')
    const ageMaxValue = params.get('idadeMax')
    const ageMin = ageMinValue === null || ageMinValue === '' ? Number.NaN : Number(ageMinValue)
    const ageMax = ageMaxValue === null || ageMaxValue === '' ? Number.NaN : Number(ageMaxValue)
    const region = String(params.get('regiao') || '').trim().toUpperCase()
    const neighborhood = String(params.get('bairro') || '').trim().slice(0, 100)
    const status = String(params.get('status') || '').trim().toUpperCase()

    const fromUtc = dateFrom ? brazilDayStartUtc(dateFrom) : null
    const toUtc = dateTo ? brazilDayEndExclusiveUtc(dateTo) : null
    if (fromUtc) filters.push(Prisma.sql`v.DataHora >= ${fromUtc}`)
    if (toUtc) filters.push(Prisma.sql`v.DataHora < ${toUtc}`)
    if (Number.isInteger(nurseId) && nurseId > 0) filters.push(Prisma.sql`v.EnfermeiraCodUsu = ${nurseId}`)
    if (Number.isInteger(patientId) && patientId > 0) filters.push(Prisma.sql`v.CodCli = ${patientId}`)
    if (patientSearch) {
      const escapedSearch = `%${patientSearch.replace(/[\[%_]/g, value => `[${value}]`)}%`
      const numericId = Number(patientSearch.replace(/^#/, ''))
      filters.push(Number.isInteger(numericId) && numericId > 0
        ? Prisma.sql`(c.Cliente LIKE ${escapedSearch} OR c.Razao LIKE ${escapedSearch} OR v.CodCli = ${numericId})`
        : Prisma.sql`(c.Cliente LIKE ${escapedSearch} OR c.Razao LIKE ${escapedSearch})`)
    }
    if (Number.isInteger(ageMin) && ageMin >= 0) filters.push(Prisma.sql`DATEDIFF(YEAR, dn.DataNascimento, CAST(v.DataHora AS date)) - CASE WHEN DATEADD(YEAR, DATEDIFF(YEAR, dn.DataNascimento, CAST(v.DataHora AS date)), dn.DataNascimento) > CAST(v.DataHora AS date) THEN 1 ELSE 0 END >= ${ageMin}`)
    if (Number.isInteger(ageMax) && ageMax >= 0) filters.push(Prisma.sql`DATEDIFF(YEAR, dn.DataNascimento, CAST(v.DataHora AS date)) - CASE WHEN DATEADD(YEAR, DATEDIFF(YEAR, dn.DataNascimento, CAST(v.DataHora AS date)), dn.DataNascimento) > CAST(v.DataHora AS date) THEN 1 ELSE 0 END <= ${ageMax}`)
    if (region === 'SALVADOR') filters.push(Prisma.sql`UPPER(LTRIM(RTRIM(c.Cidade))) LIKE N'%SALVADOR%'`)
    if (region === 'LAURO DE FREITAS') filters.push(Prisma.sql`UPPER(LTRIM(RTRIM(c.Cidade))) LIKE N'%LAURO DE FREITAS%'`)
    if (neighborhood) {
      const escapedBairro = `%${neighborhood.replace(/[\[%_]/g, value => `[${value}]`)}%`
      filters.push(Prisma.sql`UPPER(LTRIM(RTRIM(ISNULL(c.Bairro, N'')))) LIKE UPPER(${escapedBairro})`)
    }
    if (status === 'VENCIDA') {
      filters.push(Prisma.sql`v.Status IN (N'PENDENTE', N'CONFIRMADA', N'EM_ATENDIMENTO')`)
    } else if (status === 'NAO_REALIZADA_OU_VENCIDA') {
      filters.push(Prisma.sql`v.Status IN (N'PENDENTE', N'CONFIRMADA', N'EM_ATENDIMENTO', N'NAO_REALIZADA')`)
    } else if (status && ['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO', 'REALIZADA', 'NAO_REALIZADA', 'CANCELADA'].includes(status)) {
      filters.push(Prisma.sql`v.Status = ${status}`)
    }

    const whereClause = filters.length ? Prisma.sql`WHERE ${Prisma.join(filters, ' AND ')}` : Prisma.empty
    const visitsRaw = await prisma.$queryRaw<any[]>(Prisma.sql`
      SELECT v.VisitaId, v.CodCli, COALESCE(c.Cliente, c.Razao) AS NomePaciente,
        c.Bairro, c.Cidade AS Regiao, dn.DataNascimento,
        CASE WHEN dn.DataNascimento IS NULL THEN NULL ELSE
          DATEDIFF(YEAR, dn.DataNascimento, CAST(v.DataHora AS date)) -
          CASE WHEN DATEADD(YEAR, DATEDIFF(YEAR, dn.DataNascimento, CAST(v.DataHora AS date)), dn.DataNascimento) > CAST(v.DataHora AS date) THEN 1 ELSE 0 END
        END AS Idade,
        v.EnfermeiraCodUsu, s.Usuario AS Enfermeira, v.DataHora, v.IniciadoEm, v.FinalizadoEm, v.Status, v.MotivoStatus,
        v.ConviteWhatsAppEm, v.RespostaCliente, v.RespostaClienteEm, sc.EscalaId,
        ev.EvolucaoId, ev.Satisfacao,
        ev.SatisfacaoMonitoramentoComunicacao, ev.SatisfacaoSuporteEnfermagem,
        ev.SatisfacaoCuidadoresDia, ev.SatisfacaoCuidadoresNoite,
        ev.SatisfacaoMonitoramentoSemana, ev.SatisfacaoMonitoramentoFimSemana,
        ev.SatisfacaoEquipeManha, ev.SatisfacaoEquipeTarde
      FROM AtendimentoClinicoVisita v
      LEFT JOIN CLIENTEs c ON c.CodCli = v.CodCli
      LEFT JOIN Senha s ON s.CodUsu = v.EnfermeiraCodUsu
      OUTER APPLY (
        SELECT TOP 1 CAST(sv.Pedido AS nvarchar(50)) AS EscalaId
        FROM Servico sv
        WHERE (sv.Codcli = c.CodCli OR sv.Codcli = c.CodCli1 OR (c.CodCli1 IS NOT NULL AND c.CodCli1 > 0 AND sv.CodCli1 = c.CodCli1))
          AND sv.DataInicio IS NOT NULL AND CAST(sv.DataInicio AS date) <= CAST(v.DataHora AS date)
          AND (sv.Status IS NULL OR LTRIM(RTRIM(sv.Status)) IN (N'', N'ATIVO', N'ATIVA'))
          AND (
            sv.DataSaida IS NULL OR CAST(sv.DataSaida AS date) >= CAST(v.DataHora AS date)
            OR (sv.DataSaida < sv.DataInicio AND CAST(v.DataHora AS date) <= (
              SELECT MAX(CAST(sh.Data AS date)) FROM Servico1 sh
              WHERE sh.Pedido = sv.Pedido AND (sh.Deletar IS NULL OR sh.Deletar <> N'S')
            ))
          )
          AND (
            COALESCE(sv.CodInd, 0) > 0 OR COALESCE(sv.CodInd2, 0) > 0 OR COALESCE(sv.CodInd3, 0) > 0
            OR EXISTS (SELECT 1 FROM Servico1 sh WHERE sh.Pedido = sv.Pedido AND (sh.Deletar IS NULL OR sh.Deletar <> N'S')
              AND (COALESCE(sh.CodInd, 0) > 0 OR COALESCE(sh.CodInd2, 0) > 0 OR COALESCE(sh.CodInd3, 0) > 0))
          )
        ORDER BY CASE WHEN sv.Codcli = c.CodCli THEN 0 WHEN sv.Codcli = c.CodCli1 THEN 1 ELSE 2 END, sv.DataInicio DESC, sv.Pedido DESC
      ) sc
      OUTER APPLY (
        SELECT TRY_CONVERT(date, CONCAT(c.Ano_Nasc, '-', RIGHT('0' + CAST(c.Mes_Nasc AS varchar(2)), 2), '-', RIGHT('0' + CAST(c.Dia_Nasc AS varchar(2)), 2)), 23) AS DataNascimento
      ) dn
      OUTER APPLY (
        SELECT TOP 1 e.EvolucaoId, e.Satisfacao, e.SatisfacaoMonitoramentoComunicacao,
          e.SatisfacaoSuporteEnfermagem, e.SatisfacaoCuidadoresDia, e.SatisfacaoCuidadoresNoite,
          e.SatisfacaoMonitoramentoSemana, e.SatisfacaoMonitoramentoFimSemana,
          e.SatisfacaoEquipeManha, e.SatisfacaoEquipeTarde
        FROM AtendimentoClinicoEvolucao e
        WHERE e.ExcluidoEm IS NULL
          AND (
            e.VisitaId = v.VisitaId
            OR (e.VisitaId IS NULL AND e.CodCli = v.CodCli AND e.EnfermeiraCodUsu = v.EnfermeiraCodUsu
              AND CAST(DATEADD(hour, -3, e.DataHora) AS date) = CAST(DATEADD(hour, -3, v.DataHora) AS date))
          )
        ORDER BY CASE WHEN e.VisitaId = v.VisitaId THEN 0 ELSE 1 END, e.DataHora DESC
      ) ev
      ${whereClause}
      ORDER BY v.DataHora DESC, v.VisitaId DESC
    `)
    const now = new Date()
    const visits = visitsRaw
      .filter(row => {
        if (status === 'VENCIDA') return isVisitOverdue(String(row.Status), row.DataHora, now)
        if (status === 'NAO_REALIZADA_OU_VENCIDA') return isVisitMissedOrOverdue(String(row.Status), row.DataHora, now)
        if (['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO'].includes(status)) return !isVisitOverdue(String(row.Status), row.DataHora, now)
        return true
      })
      .map(row => {
        const inicioMs = row.IniciadoEm ? new Date(row.IniciadoEm).getTime() : Number.NaN
        const fimMs = row.FinalizadoEm ? new Date(row.FinalizadoEm).getTime() : Number.NaN
        const duracaoMinutos = Number.isFinite(inicioMs) && Number.isFinite(fimMs) && fimMs >= inicioMs
          ? Math.max(1, Math.round((fimMs - inicioMs) / 60_000))
          : null
        return {
          ...row,
          DuracaoMinutos: duracaoMinutos,
          StatusEfetivo: getEffectiveVisitStatus(String(row.Status), row.DataHora, now),
          StatusLabel: getVisitStatusLabel(String(row.Status), row.DataHora, now),
        }
      })
    const enfermeiras = await prisma.$queryRaw<Array<{ CodUsu: number; Usuario: string | null }>>`
      SELECT CodUsu, Usuario FROM Senha
      WHERE (UPPER(LTRIM(RTRIM(ISNULL(Op106, '')))) = 'X' OR AtendimentoClinico = 1)
      ORDER BY Usuario
    `
    const media = (field: typeof ratingFields[number]) => {
      const values = visits.map(row => Number(row[field])).filter(value => Number.isFinite(value) && value >= 1 && value <= 5)
      return values.length ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1)) : null
    }
    const countRatings = (field: typeof ratingFields[number]) => visits.filter(row => Number(row[field]) >= 1 && Number(row[field]) <= 5).length
    const allRatings: number[] = []
    visits.forEach(row => {
      for (const ratingField of ratingFields) {
        const value = Number(row[ratingField])
        if (Number.isFinite(value) && value >= 1 && value <= 5) allRatings.push(value)
      }
    })
    const completedCount = visits.filter(row => row.Status === 'REALIZADA').length
    const allRatingFields = [...ratingFields, ...legacyRatingFields]
    const hasSatisfaction = (row: Record<string, any>) => allRatingFields.some(field => Number(row[field]) >= 1 && Number(row[field]) <= 5) || Boolean(String(row.Satisfacao || '').trim())
    const satisfactionCount = visits.filter(hasSatisfaction).length
    const completedSatisfactionCount = visits.filter(row => row.Status === 'REALIZADA' && hasSatisfaction(row)).length
    const monthly = new Map<string, { visitas: number; respostas: number; ratings: number[] }>()
    const monthKey = (value: Date | string) => new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
    }).format(new Date(value))
    for (const row of visits) {
      const key = monthKey(row.DataHora)
      const item = monthly.get(key) || { visitas: 0, respostas: 0, ratings: [] }
      item.visitas += 1
      const scores = ratingFields.map(field => Number(row[field])).filter(value => Number.isFinite(value) && value >= 1 && value <= 5)
      if (allRatingFields.some(field => Number(row[field]) >= 1 && Number(row[field]) <= 5) || String(row.Satisfacao || '').trim()) item.respostas += 1
      item.ratings.push(...scores)
      monthly.set(key, item)
    }
    const tendenciaMensal = Array.from(monthly, ([mes, item]) => ({
      mes,
      visitas: item.visitas,
      respostas: item.respostas,
      media: item.ratings.length ? Number((item.ratings.reduce((sum, value) => sum + value, 0) / item.ratings.length).toFixed(1)) : null,
    })).sort((a, b) => a.mes.localeCompare(b.mes))

    const adherenceGroups = new Map<string, { mes: string; enfermeiraId: number; enfermeira: string; escalaId: string; previstas: number; realizadas: number; naoRealizadas: number; emAberto: number }>()
    for (const row of visits) {
      if (row.Status === 'CANCELADA') continue
      const mes = monthKey(row.DataHora)
      const enfermeiraId = Number(row.EnfermeiraCodUsu)
      const escalaId = String(row.EscalaId || 'Sem escala identificada')
      const key = `${mes}:${enfermeiraId}:${escalaId}`
      const group = adherenceGroups.get(key) || { mes, enfermeiraId, enfermeira: String(row.Enfermeira || `Profissional #${enfermeiraId}`), escalaId, previstas: 0, realizadas: 0, naoRealizadas: 0, emAberto: 0 }
      group.previstas += 1
      if (row.Status === 'REALIZADA') group.realizadas += 1
      else if (isVisitMissedOrOverdue(String(row.Status), row.DataHora, now)) group.naoRealizadas += 1
      else group.emAberto += 1
      adherenceGroups.set(key, group)
    }
    const aderencia = Array.from(adherenceGroups.values()).map(group => ({ ...group, percentual: group.previstas ? Number((group.realizadas * 100 / group.previstas).toFixed(1)) : 0 }))
    const lowSatisfaction = visits.flatMap(row => {
      const scores = allRatingFields.map(field => Number(row[field])).filter(value => Number.isFinite(value) && value >= 1 && value <= 5)
      if (!scores.length || Math.min(...scores) > 3) return []
      return [{ VisitaId: row.VisitaId, CodCli: row.CodCli, NomePaciente: row.NomePaciente, Enfermeira: row.Enfermeira, DataHora: row.DataHora, menorNota: Math.min(...scores) }]
    })

    const onTimeOpenCount = visits.filter(row => ['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO'].includes(row.Status) && !isVisitOverdue(String(row.Status), row.DataHora, now)).length
    const overdueCount = visits.filter(row => isVisitOverdue(String(row.Status), row.DataHora, now)).length
    const explicitlyMissedCount = visits.filter(row => row.Status === 'NAO_REALIZADA').length
    const missedTotalCount = overdueCount + explicitlyMissedCount
    const cancelledCount = visits.filter(row => row.Status === 'CANCELADA').length
    const plannedCount = visits.length - cancelledCount
    const durations = visits.map(row => row.DuracaoMinutos).filter((v): v is number => typeof v === 'number' && v > 0)
    const duracaoMediaMinutos = durations.length ? Math.round(durations.reduce((s, v) => s + v, 0) / durations.length) : null

    // Produtividade & SLA por enfermeira, por bairro e WhatsApp
    const nurseProdMap = new Map<number, {
      enfermeiraId: number; enfermeira: string; total: number; realizadas: number; naoRealizadas: number; canceladas: number
      durations: number[]; visitasCurtas: number; visitasLongas: number
      convitesWa: number; confirmadasWa: number; recusadasOuAlteracaoWa: number
      bairros: Set<string>
    }>()
    const hoodProdMap = new Map<string, { bairro: string; total: number; realizadas: number; naoRealizadas: number; durations: number[] }>()
    let waConvitesTotal = 0
    let waConfirmadasTotal = 0
    let waRecusasTotal = 0
    let waSolicitouAlteracaoTotal = 0

    for (const row of visits) {
      const nId = Number(row.EnfermeiraCodUsu) || 0
      const nName = String(row.Enfermeira || `Profissional #${nId}`)
      const np = nurseProdMap.get(nId) || {
        enfermeiraId: nId, enfermeira: nName, total: 0, realizadas: 0, naoRealizadas: 0, canceladas: 0,
        durations: [], visitasCurtas: 0, visitasLongas: 0,
        convitesWa: 0, confirmadasWa: 0, recusadasOuAlteracaoWa: 0, bairros: new Set<string>(),
      }
      np.total += 1
      if (row.Status === 'REALIZADA') np.realizadas += 1
      else if (row.Status === 'CANCELADA') np.canceladas += 1
      else if (isVisitMissedOrOverdue(String(row.Status), row.DataHora, now)) np.naoRealizadas += 1
      if (typeof row.DuracaoMinutos === 'number' && row.DuracaoMinutos > 0) {
        np.durations.push(row.DuracaoMinutos)
        if (row.DuracaoMinutos < 15) np.visitasCurtas += 1
        if (row.DuracaoMinutos > 120) np.visitasLongas += 1
      }
      if (row.ConviteWhatsAppEm) {
        np.convitesWa += 1
        waConvitesTotal += 1
      }
      const respCli = String(row.RespostaCliente || '').toUpperCase()
      if (respCli === 'CONFIRMADA') {
        np.confirmadasWa += 1
        waConfirmadasTotal += 1
      } else if (respCli === 'REJEITADA') {
        np.recusadasOuAlteracaoWa += 1
        waRecusasTotal += 1
      } else if (respCli === 'SOLICITOU_ALTERACAO' || respCli === 'ATENDIDA_SOLICITACAO') {
        np.recusadasOuAlteracaoWa += 1
        waSolicitouAlteracaoTotal += 1
      }
      const hoodLabel = String(row.Bairro || '').trim() || 'Bairro não informado'
      np.bairros.add(hoodLabel)
      nurseProdMap.set(nId, np)

      const hp = hoodProdMap.get(hoodLabel) || { bairro: hoodLabel, total: 0, realizadas: 0, naoRealizadas: 0, durations: [] }
      hp.total += 1
      if (row.Status === 'REALIZADA') hp.realizadas += 1
      else if (isVisitMissedOrOverdue(String(row.Status), row.DataHora, now)) hp.naoRealizadas += 1
      if (typeof row.DuracaoMinutos === 'number' && row.DuracaoMinutos > 0) hp.durations.push(row.DuracaoMinutos)
      hoodProdMap.set(hoodLabel, hp)
    }

    const porEnfermeira = Array.from(nurseProdMap.values())
      .map(item => {
        const planned = item.total - item.canceladas
        const mediaMin = item.durations.length ? Math.round(item.durations.reduce((a, b) => a + b, 0) / item.durations.length) : null
        return {
          enfermeiraId: item.enfermeiraId,
          enfermeira: item.enfermeira,
          total: item.total,
          realizadas: item.realizadas,
          naoRealizadas: item.naoRealizadas,
          canceladas: item.canceladas,
          taxaRealizacao: planned ? Number((item.realizadas * 100 / planned).toFixed(1)) : null,
          duracaoMediaMinutos: mediaMin,
          visitasCurtas: item.visitasCurtas,
          visitasLongas: item.visitasLongas,
          convitesWa: item.convitesWa,
          confirmadasWa: item.confirmadasWa,
          recusadasOuAlteracaoWa: item.recusadasOuAlteracaoWa,
          bairrosAtendidos: item.bairros.size,
        }
      })
      .sort((a, b) => b.total - a.total)

    const porBairro = Array.from(hoodProdMap.values())
      .map(item => ({
        bairro: item.bairro,
        total: item.total,
        realizadas: item.realizadas,
        naoRealizadas: item.naoRealizadas,
        taxaRealizacao: item.total ? Number((item.realizadas * 100 / item.total).toFixed(1)) : 0,
        duracaoMediaMinutos: item.durations.length ? Math.round(item.durations.reduce((a, b) => a + b, 0) / item.durations.length) : null,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 20)

    const escalasAltoRisco = await prisma.$queryRaw<Array<{
      CodCli: number; NomePaciente: string | null; Tipo: string; Pontuacao: number; Classificacao: string; NivelRisco: string; DataHora: Date; Enfermeira: string | null
    }>>`
      ;WITH Ultimas AS (
        SELECT e.CodCli, e.Tipo, e.Pontuacao, e.Classificacao, e.NivelRisco, e.DataHora, e.EnfermeiraCodUsu,
               ROW_NUMBER() OVER (PARTITION BY e.CodCli, e.Tipo ORDER BY e.DataHora DESC, e.AvaliacaoId DESC) AS rn
        FROM AtendimentoClinicoEscalaGeriatrica e
        WHERE e.ExcluidoEm IS NULL
      )
      SELECT TOP 30 u.CodCli, COALESCE(c.Cliente, c.Razao) AS NomePaciente,
        u.Tipo, u.Pontuacao, u.Classificacao, u.NivelRisco, u.DataHora, s.Usuario AS Enfermeira
      FROM Ultimas u
      LEFT JOIN CLIENTEs c ON c.CodCli = u.CodCli
      LEFT JOIN Senha s ON s.CodUsu = u.EnfermeiraCodUsu
      WHERE u.rn = 1 AND UPPER(u.NivelRisco) IN (N'ALTO', N'MODERADO')
      ORDER BY CASE UPPER(u.NivelRisco) WHEN N'ALTO' THEN 0 ELSE 1 END, u.DataHora DESC
    `

    return NextResponse.json({
      sucesso: true,
      visitas: visits,
      enfermeiras: enfermeiras.map(user => ({ id: user.CodUsu, nome: user.Usuario || `Usuário ${user.CodUsu}` })),
      aderencia,
      alertasSatisfacao: lowSatisfaction,
      produtividade: {
        porEnfermeira,
        porBairro,
        whatsapp: {
          convitesEnviados: waConvitesTotal,
          confirmadas: waConfirmadasTotal,
          recusadas: waRecusasTotal,
          solicitacoesAlteracao: waSolicitouAlteracaoTotal,
          taxaConfirmacao: waConvitesTotal ? Number((waConfirmadasTotal * 100 / waConvitesTotal).toFixed(1)) : null,
        },
        escalasAltoRisco: escalasAltoRisco.map(row => ({
          codCli: Number(row.CodCli),
          nomePaciente: row.NomePaciente || `Idoso #${row.CodCli}`,
          tipo: row.Tipo,
          pontuacao: Number(row.Pontuacao),
          classificacao: row.Classificacao,
          nivelRisco: row.NivelRisco,
          dataHora: row.DataHora,
          enfermeira: row.Enfermeira || 'Equipe clínica',
        })),
      },
      resumo: {
        total: visits.length,
        realizadas: completedCount,
        pendentes: onTimeOpenCount,
        foraDoHorario: overdueCount,
        naoRealizadas: explicitlyMissedCount,
        naoRealizadasTotal: missedTotalCount,
        canceladas: cancelledCount,
        duracaoMediaMinutos,
        taxaRealizacao: plannedCount ? Number((completedCount * 100 / plannedCount).toFixed(1)) : null,
        comSatisfacao: satisfactionCount,
        taxaRespostaSatisfacao: completedCount ? Number((completedSatisfactionCount * 100 / completedCount).toFixed(1)) : null,
        tendenciaMensal,
        mediaGeralSatisfacao: allRatings.length ? Number((allRatings.reduce((sum, value) => sum + value, 0) / allRatings.length).toFixed(1)) : null,
        mediasSatisfacao: {
          monitoramentoComunicacao: media('SatisfacaoMonitoramentoComunicacao'),
          suporteEnfermagem: media('SatisfacaoSuporteEnfermagem'),
          cuidadoresDia: media('SatisfacaoCuidadoresDia'),
          cuidadoresNoite: media('SatisfacaoCuidadoresNoite'),
        },
        quantidadeAvaliacoes: {
          monitoramentoComunicacao: countRatings('SatisfacaoMonitoramentoComunicacao'),
          suporteEnfermagem: countRatings('SatisfacaoSuporteEnfermagem'),
          cuidadoresDia: countRatings('SatisfacaoCuidadoresDia'),
          cuidadoresNoite: countRatings('SatisfacaoCuidadoresNoite'),
        },
      },
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao carregar relatórios clínicos', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar os relatórios clínicos' }, { status: 500 })
  }
}
