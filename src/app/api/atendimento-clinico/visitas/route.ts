import { randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { hasPrivilegedAccess, requireActiveClinicalAccess } from '@/lib/profileAccess'
import { brazilDateKey, hasScaleForPatientOnDate, isValidDateKey } from '@/lib/clinicalPatientEligibility'
import { brazilDayEndExclusiveUtc, brazilDayStartUtc } from '@/lib/visitScheduleRules'
import { pickBestVisitPhone } from '@/lib/whatsappInvite'
import { getClinicalSettings } from '@/lib/clinicalSettings'
import { checkNurseVisitIntervalConflict } from '@/lib/visitIntervalCheck'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied

  try {
    await ensureAtendimentoClinicoTables()
    const userId = Number(request.headers.get('x-user-id'))
    const isAdmin = hasPrivilegedAccess(request)
    const start = request.nextUrl.searchParams.get('inicio') || brazilDateKey(new Date())!
    const end = request.nextUrl.searchParams.get('fim') || start
    if (!isValidDateKey(start) || !isValidDateKey(end)) {
      return NextResponse.json({ sucesso: false, mensagem: 'Período de consulta inválido' }, { status: 400 })
    }
    const startUtc = brazilDayStartUtc(start)
    const endUtc = brazilDayEndExclusiveUtc(end)
    if (!startUtc || !endUtc || endUtc.getTime() <= startUtc.getTime()) {
      return NextResponse.json({ sucesso: false, mensagem: 'Período de consulta inválido' }, { status: 400 })
    }
    if (endUtc.getTime() - startUtc.getTime() > 400 * 24 * 60 * 60 * 1000) {
      return NextResponse.json({ sucesso: false, mensagem: 'O intervalo máximo de consulta da agenda é de 400 dias.' }, { status: 400 })
    }

    const rows = await prisma.$queryRaw<any[]>`
      SELECT v.VisitaId, v.CodCli, COALESCE(c.Cliente, c.Razao) AS NomePaciente,
        c.Endereco, c.Bairro, c.Cidade, c.Tel AS CliTel, c.Tel2 AS CliTel2,
        c.CodCli1 AS ResponsavelCodCli, COALESCE(resp.Cliente, resp.Razao) AS ResponsavelNome,
        resp.Tel AS RespTel, resp.Tel2 AS RespTel2,
        v.EnfermeiraCodUsu, s.Usuario AS Enfermeira, v.DataHora, v.Status,
        v.IniciadoEm, v.FinalizadoEm, v.MotivoStatus,
        v.TokenConfirmacao, v.RespostaCliente, v.RespostaClienteEm, v.ConviteWhatsAppEm,
        evDay.EvolucaoId AS EvolucaoNoDiaId
      FROM AtendimentoClinicoVisita v
      LEFT JOIN CLIENTEs c ON c.CodCli = v.CodCli
      LEFT JOIN CLIENTEs resp ON resp.CodCli = c.CodCli1
      LEFT JOIN Senha s ON s.CodUsu = v.EnfermeiraCodUsu
      OUTER APPLY (
        SELECT TOP 1 e.EvolucaoId
        FROM AtendimentoClinicoEvolucao e
        WHERE e.ExcluidoEm IS NULL
          AND (
            e.VisitaId = v.VisitaId
            OR (e.VisitaId IS NULL AND e.CodCli = v.CodCli AND CAST(DATEADD(hour, -3, e.DataHora) AS date) = CAST(DATEADD(hour, -3, v.DataHora) AS date))
          )
        ORDER BY CASE WHEN e.VisitaId = v.VisitaId THEN 0 ELSE 1 END, e.DataHora DESC
      ) evDay
      WHERE v.ExcluidoEm IS NULL
        AND v.DataHora >= ${startUtc}
        AND v.DataHora < ${endUtc}
        AND (${isAdmin ? 1 : 0} = 1 OR v.EnfermeiraCodUsu = ${userId})
      ORDER BY v.DataHora ASC
    `
    const visitas = rows.map(row => {
      const resolved = pickBestVisitPhone({
        codCli: Number(row.CodCli),
        cliTel: row.CliTel,
        cliTel2: row.CliTel2,
        respCodCli: row.ResponsavelCodCli ? Number(row.ResponsavelCodCli) : null,
        respTel: row.RespTel,
        respTel2: row.RespTel2,
      })
      return {
        VisitaId: Number(row.VisitaId),
        CodCli: Number(row.CodCli),
        NomePaciente: row.NomePaciente,
        Endereco: row.Endereco,
        Bairro: row.Bairro,
        Cidade: row.Cidade,
        ResponsavelCodCli: row.ResponsavelCodCli ? Number(row.ResponsavelCodCli) : null,
        ResponsavelNome: row.ResponsavelNome || null,
        TelefoneWhatsApp: resolved?.phoneWa || null,
        TelefoneExibicao: resolved?.phoneDisplay || null,
        TelefoneOrigem: resolved?.source || null,
        EnfermeiraCodUsu: Number(row.EnfermeiraCodUsu),
        Enfermeira: row.Enfermeira,
        DataHora: row.DataHora,
        Status: row.Status,
        IniciadoEm: row.IniciadoEm,
        FinalizadoEm: row.FinalizadoEm,
        MotivoStatus: row.MotivoStatus,
        TokenConfirmacao: row.TokenConfirmacao || null,
        RespostaCliente: row.RespostaCliente || null,
        RespostaClienteEm: row.RespostaClienteEm || null,
        ConviteWhatsAppEm: row.ConviteWhatsAppEm || null,
        EvolucaoNoDiaId: row.EvolucaoNoDiaId ? Number(row.EvolucaoNoDiaId) : null,
      }
    })
    const enfermeiras = await prisma.$queryRaw<Array<{ CodUsu: number; Usuario: string | null }>>`
      SELECT CodUsu, Usuario FROM Senha
      WHERE (UPPER(LTRIM(RTRIM(ISNULL(Op106, '')))) = 'X' OR AtendimentoClinico = 1)
      ORDER BY Usuario
    `
    return NextResponse.json(
      { sucesso: true, visitas, enfermeiras: enfermeiras.map(user => ({ id: user.CodUsu, nome: user.Usuario || `Usuário ${user.CodUsu}` })) },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    )
  } catch (error) {
    console.error('Falha ao listar visitas clínicas', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar a agenda clínica' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied

  try {
    await ensureAtendimentoClinicoTables()
    let body: Record<string, any>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ sucesso: false, mensagem: 'Requisição inválida.' }, { status: 400 })
    }
    const settings = await getClinicalSettings()
    const isAdmin = hasPrivilegedAccess(request)
    const ignorarIntervalo = body.ignorarIntervalo === true
    const codCli = Number(body.codCli)
    const userId = Number(request.headers.get('x-user-id'))
    let enfermeiraCodUsu = userId
    if (isAdmin) {
      enfermeiraCodUsu = Number(body.enfermeiraCodUsu)
      if (!Number.isInteger(enfermeiraCodUsu) || enfermeiraCodUsu < 1) {
        return NextResponse.json({ sucesso: false, mensagem: 'Selecione uma enfermeira habilitada para a visita' }, { status: 400 })
      }
      const permittedNurse = await prisma.$queryRaw<any[]>`
        SELECT TOP 1 CodUsu FROM Senha
        WHERE CodUsu = ${enfermeiraCodUsu} AND (UPPER(LTRIM(RTRIM(ISNULL(Op106, '')))) = 'X' OR AtendimentoClinico = 1)
      `
      if (!permittedNurse.length) return NextResponse.json({ sucesso: false, mensagem: 'A profissional selecionada não está habilitada para visitas' }, { status: 400 })
    }
    const dataHora = new Date(body.dataHora)
    if (!Number.isInteger(codCli) || codCli < 1 || !Number.isInteger(enfermeiraCodUsu) || !Number.isFinite(dataHora.getTime())) {
      return NextResponse.json({ sucesso: false, mensagem: 'Paciente e data da visita são obrigatórios' }, { status: 400 })
    }
    if (settings.bloquearHorarioPassado && dataHora.getTime() <= Date.now()) {
      return NextResponse.json({ sucesso: false, mensagem: 'Escolha um horário futuro para a visita (bloqueio de horário passado ativo nas configurações).' }, { status: 400 })
    }
    const patient = await prisma.$queryRaw<Array<{ CodCli: number; Bairro: string | null }>>`SELECT TOP 1 CodCli, Bairro FROM CLIENTEs WHERE CodCli = ${codCli}`
    if (!patient.length) return NextResponse.json({ sucesso: false, mensagem: 'Paciente não encontrado' }, { status: 404 })
    if (settings.exigirEscalaAtiva && !await hasScaleForPatientOnDate(codCli, dataHora)) {
      return NextResponse.json({ sucesso: false, mensagem: 'O idoso precisa ter escala ativa e equipe atribuída na data da visita (regra ativa nas configurações).' }, { status: 400 })
    }
    const created = await prisma.$transaction(async transaction => {
      const conflict = await checkNurseVisitIntervalConflict({
        tx: transaction,
        nurseId: enfermeiraCodUsu,
        targetDate: dataHora,
        targetNeighborhood: patient[0]?.Bairro,
        settings,
        isAdmin,
      })
      if (conflict.hasConflict && !(ignorarIntervalo && conflict.canOverride)) {
        return { conflict, visit: null }
      }
      const token = randomBytes(16).toString('hex')
      const inserted = await transaction.$queryRaw<any[]>`
        INSERT INTO AtendimentoClinicoVisita (CodCli, EnfermeiraCodUsu, DataHora, TokenConfirmacao)
        OUTPUT INSERTED.VisitaId, INSERTED.CodCli, INSERTED.DataHora, INSERTED.Status, INSERTED.TokenConfirmacao
        VALUES (${codCli}, ${enfermeiraCodUsu}, ${dataHora}, ${token})
      `
      const auditDetail = conflict.hasConflict
        ? `Agendada com confirmação de exceção ao intervalo de ${conflict.intervalMinutes} min`
        : null
      await transaction.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${userId}, N'VISITA_AGENDADA', N'VISITA', ${String(inserted[0].VisitaId)}, ${codCli}, ${auditDetail})
      `
      return { conflict: null, visit: inserted[0] }
    }, { isolationLevel: 'Serializable' })
    if (created.conflict) {
      return NextResponse.json(
        {
          sucesso: false,
          codigo: 'CONFLITO_INTERVALO',
          podeConfirmar: created.conflict.canOverride,
          intervaloMinutos: created.conflict.intervalMinutes,
          mensagem: created.conflict.message,
        },
        { status: 409 },
      )
    }
    return NextResponse.json({ sucesso: true, visita: created.visit }, { status: 201 })
  } catch (error) {
    console.error('Falha ao criar visita clínica', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível agendar a visita' }, { status: 500 })
  }
}
