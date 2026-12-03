import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { getEffectiveVisitStatus, getVisitStatusLabel, isVisitOverdue } from '@/lib/visitScheduleRules'

export const dynamic = 'force-dynamic'
export const revalidate = 0

function isValidToken(token: string) {
  return /^[a-f0-9]{24,64}$/i.test(token)
}

function cleanPatientName(value?: string | null) {
  return String(value || '').trim() || 'Paciente'
}

export async function GET(_request: NextRequest, { params }: { params: { token: string } }) {
  const token = String(params.token || '').trim()
  if (!isValidToken(token)) {
    return NextResponse.json({ sucesso: false, mensagem: 'Link de confirmação inválido.' }, { status: 400 })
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
    `

    const visit = rows[0]
    if (!visit) {
      return NextResponse.json({ sucesso: false, mensagem: 'Agendamento não encontrado ou link expirado.' }, { status: 404 })
    }

    const now = new Date()
    const overdue = isVisitOverdue(visit.Status, visit.DataHora, now)
    const statusEfetivo = getEffectiveVisitStatus(visit.Status, visit.DataHora, now)
    const statusLabel = getVisitStatusLabel(visit.Status, visit.DataHora, now)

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
        motivoStatus: visit.MotivoStatus || null,
        canConfirm: visit.Status === 'PENDENTE' && !overdue,
        canReject: visit.Status === 'PENDENTE' && !overdue,
        canRequestChange: visit.Status === 'CONFIRMADA' && !overdue && visit.RespostaCliente !== 'SOLICITOU_ALTERACAO',
      },
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao consultar agendamento público', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar os dados da visita.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest, { params }: { params: { token: string } }) {
  const token = String(params.token || '').trim()
  if (!isValidToken(token)) {
    return NextResponse.json({ sucesso: false, mensagem: 'Link de confirmação inválido.' }, { status: 400 })
  }

  try {
    await ensureAtendimentoClinicoTables()
    const body = await request.json()
    const acao = String(body.acao || '').trim().toLowerCase()
    const motivo = String(body.motivo || '').trim().slice(0, 300) || null

    if (!['confirmar', 'rejeitar', 'solicitar_alteracao'].includes(acao)) {
      return NextResponse.json({ sucesso: false, mensagem: 'Ação inválida.' }, { status: 400 })
    }

    const rows = await prisma.$queryRaw<Array<{
      VisitaId: number; CodCli: number; Status: string; DataHora: Date; RespostaCliente: string | null
    }>>`
      SELECT TOP 1 VisitaId, CodCli, Status, DataHora, RespostaCliente
      FROM AtendimentoClinicoVisita
      WHERE TokenConfirmacao = ${token}
    `
    const visit = rows[0]
    if (!visit) {
      return NextResponse.json({ sucesso: false, mensagem: 'Agendamento não encontrado.' }, { status: 404 })
    }

    const now = new Date()
    if (isVisitOverdue(visit.Status, visit.DataHora, now) || ['REALIZADA', 'NAO_REALIZADA'].includes(visit.Status)) {
      return NextResponse.json(
        { sucesso: false, mensagem: 'Este agendamento não está mais disponível para resposta. Por favor, entre em contato com a Cuida e Amor.' },
        { status: 400 },
      )
    }

    if (acao === 'confirmar') {
      if (visit.Status === 'CONFIRMADA') {
        return NextResponse.json({ sucesso: true, status: 'CONFIRMADA', respostaCliente: 'CONFIRMADA', mensagem: 'Esta visita já está confirmada.' })
      }
      if (visit.Status !== 'PENDENTE') {
        return NextResponse.json({ sucesso: false, mensagem: 'Este agendamento não permite confirmação no momento.' }, { status: 400 })
      }
      await prisma.$transaction(async tx => {
        await tx.$executeRaw`
          UPDATE AtendimentoClinicoVisita
          SET Status = N'CONFIRMADA', RespostaCliente = N'CONFIRMADA', RespostaClienteEm = SYSUTCDATETIME()
          WHERE VisitaId = ${Number(visit.VisitaId)}
        `
        await tx.$executeRaw`
          INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
          VALUES (0, N'VISITA_CONFIRMADA_CLIENTE', N'VISITA', ${String(visit.VisitaId)}, ${Number(visit.CodCli)}, N'Visita confirmada pelo cliente/familiar via link WhatsApp')
        `
      })
      return NextResponse.json({
        sucesso: true,
        status: 'CONFIRMADA',
        respostaCliente: 'CONFIRMADA',
        mensagem: 'Visita confirmada com sucesso! Nossa equipe estará no horário combinado.',
      })
    }

    if (acao === 'rejeitar') {
      if (visit.Status !== 'PENDENTE') {
        return NextResponse.json({ sucesso: false, mensagem: 'Este agendamento não pode ser recusado diretamente. Entre em contato com a Cuida e Amor.' }, { status: 400 })
      }
      const reasonText = motivo || 'Recusada pelo cliente/familiar via link WhatsApp'
      await prisma.$transaction(async tx => {
        await tx.$executeRaw`
          UPDATE AtendimentoClinicoVisita
          SET Status = N'CANCELADA', RespostaCliente = N'REJEITADA', RespostaClienteEm = SYSUTCDATETIME(), MotivoStatus = ${reasonText}
          WHERE VisitaId = ${Number(visit.VisitaId)}
        `
        await tx.$executeRaw`
          INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
          VALUES (0, N'VISITA_REJEITADA_CLIENTE', N'VISITA', ${String(visit.VisitaId)}, ${Number(visit.CodCli)}, ${reasonText})
        `
      })
      return NextResponse.json({
        sucesso: true,
        status: 'CANCELADA',
        respostaCliente: 'REJEITADA',
        mensagem: 'Resposta registrada. Nossa equipe da Cuida e Amor foi notificada para ajustar ou remarcar a visita.',
      })
    }

    // acao === 'solicitar_alteracao' (somente após confirmada — NÃO cancela nem remarca automaticamente!)
    if (visit.Status !== 'CONFIRMADA') {
      return NextResponse.json({ sucesso: false, mensagem: 'Esta solicitação está disponível apenas para visitas confirmadas.' }, { status: 400 })
    }
    const requestReason = motivo || 'Cliente solicitou remarcação ou cancelamento após confirmação'
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`
        UPDATE AtendimentoClinicoVisita
        SET RespostaCliente = N'SOLICITOU_ALTERACAO', RespostaClienteEm = SYSUTCDATETIME(), MotivoStatus = ${requestReason}
        WHERE VisitaId = ${Number(visit.VisitaId)}
      `
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (0, N'VISITA_SOLICITACAO_ALTERACAO_CLIENTE', N'VISITA', ${String(visit.VisitaId)}, ${Number(visit.CodCli)}, ${requestReason})
      `
    })
    return NextResponse.json({
      sucesso: true,
      status: 'CONFIRMADA',
      respostaCliente: 'SOLICITOU_ALTERACAO',
      mensagem: 'Solicitação enviada! Um alerta foi criado para nossa equipe. Por favor, entre em contato com a Cuida e Amor para confirmarmos o cancelamento ou o novo horário.',
    })
  } catch (error) {
    console.error('Falha ao registrar resposta pública da visita', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível registrar sua resposta. Tente novamente.' }, { status: 500 })
  }
}
