import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { getEffectiveVisitStatus, getVisitStatusLabel, isVisitOverdue } from '@/lib/visitScheduleRules'
import { checkRateLimit, getClientIp, recordRateLimitHit } from '@/lib/rateLimit'
import { getClinicalSettings } from '@/lib/clinicalSettings'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const PUBLIC_WINDOW_MS = 15 * 60 * 1000
const PUBLIC_MAX_WRITES = 25

function isValidToken(token: string) {
  return /^[a-f0-9]{24,64}$/i.test(token)
}

function cleanPatientName(value?: string | null) {
  return String(value || '').trim() || 'Paciente'
}

const PUBLIC_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
  'Referrer-Policy': 'no-referrer',
}

export async function GET(_request: NextRequest, { params }: { params: { token: string } }) {
  const token = String(params.token || '').trim()
  if (!isValidToken(token)) {
    return NextResponse.json({ sucesso: false, mensagem: 'Link de confirmação inválido.' }, { status: 400, headers: PUBLIC_HEADERS })
  }

  try {
    await ensureAtendimentoClinicoTables()
    const rows = await prisma.$queryRaw<Array<{
      VisitaId: number; CodCli: number; NomePaciente: string | null; ResponsavelNome: string | null
      Enfermeira: string | null; DataHora: Date; Status: string; MotivoStatus: string | null
      RespostaCliente: string | null; RespostaClienteEm: Date | null
    }>>`
      SELECT TOP 1 v.VisitaId, v.CodCli,
        COALESCE(NULLIF(LTRIM(RTRIM(c.Cliente)), ''), c.Razao) AS NomePaciente,
        COALESCE(NULLIF(LTRIM(RTRIM(resp.Cliente)), ''), resp.Razao) AS ResponsavelNome,
        s.Usuario AS Enfermeira, v.DataHora, v.Status, v.MotivoStatus,
        v.RespostaCliente, v.RespostaClienteEm
      FROM AtendimentoClinicoVisita v
      LEFT JOIN CLIENTEs c ON c.CodCli = v.CodCli
      LEFT JOIN CLIENTEs resp ON resp.CodCli = c.CodCli1
      LEFT JOIN Senha s ON s.CodUsu = v.EnfermeiraCodUsu
      WHERE v.TokenConfirmacao = ${token}
        AND v.ExcluidoEm IS NULL
    `

    const visit = rows[0]
    if (!visit) {
      return NextResponse.json({ sucesso: false, mensagem: 'Agendamento não encontrado ou link expirado.' }, { status: 404, headers: PUBLIC_HEADERS })
    }

    const settings = await getClinicalSettings()
    const now = new Date()
    const overdue = isVisitOverdue(visit.Status, visit.DataHora, now)
    const statusEfetivo = getEffectiveVisitStatus(visit.Status, visit.DataHora, now)
    const statusLabel = getVisitStatusLabel(visit.Status, visit.DataHora, now)
    // Nunca expõe observações internas da equipe: retorna motivo apenas se originado pelo próprio cliente
    const clientOriginatedReason = ['REJEITADA', 'SOLICITOU_ALTERACAO'].includes(String(visit.RespostaCliente || ''))
      ? (visit.MotivoStatus || null)
      : null

    return NextResponse.json({
      sucesso: true,
      visita: {
        paciente: cleanPatientName(visit.NomePaciente),
        responsavel: visit.ResponsavelNome ? String(visit.ResponsavelNome).trim() : null,
        enfermeira: visit.Enfermeira ? String(visit.Enfermeira).trim() : 'Equipe de enfermagem',
        dataHora: visit.DataHora,
        status: visit.Status,
        statusEfetivo,
        statusLabel,
        overdue,
        respostaCliente: visit.RespostaCliente || null,
        respostaClienteEm: visit.RespostaClienteEm || null,
        motivoStatus: clientOriginatedReason,
        canConfirm: visit.Status === 'PENDENTE' && !overdue,
        canReject: visit.Status === 'PENDENTE' && !overdue,
        canRequestChange: visit.Status === 'CONFIRMADA' && !overdue && visit.RespostaCliente !== 'SOLICITOU_ALTERACAO',
        whatsappCentral: settings.whatsappCentral || null,
        duracaoCalendarioMinutos: settings.duracaoCalendarioMinutos,
      },
    }, { headers: PUBLIC_HEADERS })
  } catch (error) {
    console.error('Falha ao consultar agendamento público', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar os dados da visita.' }, { status: 500, headers: PUBLIC_HEADERS })
  }
}

export async function POST(request: NextRequest, { params }: { params: { token: string } }) {
  const token = String(params.token || '').trim()
  if (!isValidToken(token)) {
    return NextResponse.json({ sucesso: false, mensagem: 'Link de confirmação inválido.' }, { status: 400, headers: PUBLIC_HEADERS })
  }

  const ip = getClientIp(request)
  const limitKey = `public-visit:${ip}`
  const limit = checkRateLimit(limitKey, PUBLIC_MAX_WRITES, PUBLIC_WINDOW_MS)
  if (!limit.allowed) {
    return NextResponse.json(
      { sucesso: false, mensagem: 'Muitas solicitações em pouco tempo. Aguarde alguns minutos e tente novamente.' },
      { status: 429, headers: { ...PUBLIC_HEADERS, 'Retry-After': String(limit.retryAfterSeconds) } },
    )
  }
  recordRateLimitHit(limitKey, PUBLIC_WINDOW_MS)

  try {
    await ensureAtendimentoClinicoTables()
    let body: Record<string, unknown>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ sucesso: false, mensagem: 'Requisição inválida.' }, { status: 400, headers: PUBLIC_HEADERS })
    }

    const acao = String(body.acao || '').trim().toLowerCase()
    const motivo = String(body.motivo || '').trim().slice(0, 300) || null

    if (!['confirmar', 'rejeitar', 'solicitar_alteracao'].includes(acao)) {
      return NextResponse.json({ sucesso: false, mensagem: 'Ação inválida.' }, { status: 400, headers: PUBLIC_HEADERS })
    }

    const outcome = await prisma.$transaction(async tx => {
      const rows = await tx.$queryRaw<Array<{
        VisitaId: number; CodCli: number; Status: string; DataHora: Date; RespostaCliente: string | null
      }>>`
        SELECT TOP 1 VisitaId, CodCli, Status, DataHora, RespostaCliente
        FROM AtendimentoClinicoVisita WITH (UPDLOCK, HOLDLOCK)
        WHERE TokenConfirmacao = ${token}
          AND ExcluidoEm IS NULL
      `
      const visit = rows[0]
      if (!visit) {
        return { status: 404, body: { sucesso: false, mensagem: 'Agendamento não encontrado.' } }
      }

      const now = new Date()
      if (isVisitOverdue(visit.Status, visit.DataHora, now) || ['REALIZADA', 'NAO_REALIZADA'].includes(visit.Status)) {
        return {
          status: 400,
          body: { sucesso: false, mensagem: 'Este agendamento não está mais disponível para resposta. Por favor, entre em contato com a Cuida e Amor.' },
        }
      }

      if (acao === 'confirmar') {
        if (visit.Status === 'CONFIRMADA') {
          return {
            status: 200,
            body: { sucesso: true, status: 'CONFIRMADA', respostaCliente: 'CONFIRMADA', mensagem: 'Esta visita já está confirmada.' },
          }
        }
        if (visit.Status !== 'PENDENTE') {
          return { status: 400, body: { sucesso: false, mensagem: 'Este agendamento não permite confirmação no momento.' } }
        }
        await tx.$executeRaw`
          UPDATE AtendimentoClinicoVisita
          SET Status = N'CONFIRMADA', RespostaCliente = N'CONFIRMADA', RespostaClienteEm = SYSUTCDATETIME()
          WHERE VisitaId = ${Number(visit.VisitaId)} AND Status = N'PENDENTE' AND ExcluidoEm IS NULL
        `
        await tx.$executeRaw`
          INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
          VALUES (0, N'VISITA_CONFIRMADA_CLIENTE', N'VISITA', ${String(visit.VisitaId)}, ${Number(visit.CodCli)}, N'Visita confirmada pelo cliente/familiar via link WhatsApp')
        `
        return {
          status: 200,
          body: {
            sucesso: true,
            status: 'CONFIRMADA',
            respostaCliente: 'CONFIRMADA',
            mensagem: 'Visita confirmada com sucesso! Nossa equipe estará no horário combinado.',
          },
        }
      }

      if (acao === 'rejeitar') {
        if (visit.Status !== 'PENDENTE') {
          return { status: 400, body: { sucesso: false, mensagem: 'Este agendamento não pode ser recusado diretamente. Entre em contato com a Cuida e Amor.' } }
        }
        const reasonText = motivo || 'Recusada pelo cliente/familiar via link WhatsApp'
        await tx.$executeRaw`
          UPDATE AtendimentoClinicoVisita
          SET Status = N'CANCELADA', RespostaCliente = N'REJEITADA', RespostaClienteEm = SYSUTCDATETIME(), MotivoStatus = ${reasonText}
          WHERE VisitaId = ${Number(visit.VisitaId)} AND Status = N'PENDENTE' AND ExcluidoEm IS NULL
        `
        await tx.$executeRaw`
          INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
          VALUES (0, N'VISITA_REJEITADA_CLIENTE', N'VISITA', ${String(visit.VisitaId)}, ${Number(visit.CodCli)}, ${reasonText})
        `
        return {
          status: 200,
          body: {
            sucesso: true,
            status: 'CANCELADA',
            respostaCliente: 'REJEITADA',
            mensagem: 'Resposta registrada. Nossa equipe da Cuida e Amor foi notificada para ajustar ou remarcar a visita.',
          },
        }
      }

      if (visit.Status !== 'CONFIRMADA') {
        return { status: 400, body: { sucesso: false, mensagem: 'Esta solicitação está disponível apenas para visitas confirmadas.' } }
      }
      const requestReason = motivo || 'Cliente solicitou remarcação ou cancelamento após confirmação'
      await tx.$executeRaw`
        UPDATE AtendimentoClinicoVisita
        SET RespostaCliente = N'SOLICITOU_ALTERACAO', RespostaClienteEm = SYSUTCDATETIME(), MotivoStatus = ${requestReason}
        WHERE VisitaId = ${Number(visit.VisitaId)} AND Status = N'CONFIRMADA' AND ExcluidoEm IS NULL
      `
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (0, N'VISITA_SOLICITACAO_ALTERACAO_CLIENTE', N'VISITA', ${String(visit.VisitaId)}, ${Number(visit.CodCli)}, ${requestReason})
      `
      return {
        status: 200,
        body: {
          sucesso: true,
          status: 'CONFIRMADA',
          respostaCliente: 'SOLICITOU_ALTERACAO',
          mensagem: 'Solicitação enviada! Um alerta foi criado para nossa equipe. Por favor, entre em contato com a Cuida e Amor para confirmarmos o cancelamento ou o novo horário.',
        },
      }
    }, { isolationLevel: 'Serializable' })

    return NextResponse.json(outcome.body, { status: outcome.status, headers: PUBLIC_HEADERS })
  } catch (error) {
    console.error('Falha ao registrar resposta pública da visita', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível registrar sua resposta. Tente novamente.' }, { status: 500, headers: PUBLIC_HEADERS })
  }
}
