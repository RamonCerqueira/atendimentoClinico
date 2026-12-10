import { randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { hasPrivilegedAccess, requireActiveClinicalAccess, requireDeletePermission } from '@/lib/profileAccess'
import { hasScaleForPatientOnDate } from '@/lib/clinicalPatientEligibility'
import { isVisitOverdue } from '@/lib/visitScheduleRules'
import { getClinicalSettings } from '@/lib/clinicalSettings'
import { checkNurseVisitIntervalConflict } from '@/lib/visitIntervalCheck'

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const id = Number(params.id)
    let body: Record<string, any>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ sucesso: false, mensagem: 'Requisição inválida.' }, { status: 400 })
    }
    if (!Number.isInteger(id) || id < 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Atualização inválida' }, { status: 400 })
    }
    const userId = Number(request.headers.get('x-user-id'))

    if (body.acao === 'concluir') {
      const visits = await prisma.$queryRaw<Array<{ VisitaId: number; CodCli: number; EnfermeiraCodUsu: number; Status: string; DataHora: Date }>>`
        SELECT TOP 1 VisitaId, CodCli, EnfermeiraCodUsu, Status, DataHora
        FROM AtendimentoClinicoVisita WHERE VisitaId = ${id} AND ExcluidoEm IS NULL
      `
      const visit = visits[0]
      if (!visit) return NextResponse.json({ sucesso: false, mensagem: 'Visita não encontrada' }, { status: 404 })
      if (!hasPrivilegedAccess(request) && Number(visit.EnfermeiraCodUsu) !== userId) {
        return NextResponse.json({ sucesso: false, mensagem: 'Você só pode concluir suas próprias visitas' }, { status: 403 })
      }
      if (!['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO'].includes(visit.Status)) {
        return NextResponse.json({ sucesso: false, mensagem: 'Esta visita não pode ser concluída no status atual.' }, { status: 400 })
      }
      // Garante que só vincula evolução desta visita OU evolução avulsa (VisitaId IS NULL) do mesmo paciente na mesma data BRT
      const evRows = await prisma.$queryRaw<Array<{ EvolucaoId: number; VisitaId: number | null }>>`
        SELECT TOP 1 EvolucaoId, VisitaId
        FROM AtendimentoClinicoEvolucao
        WHERE ExcluidoEm IS NULL
          AND (
            VisitaId = ${id}
            OR (VisitaId IS NULL AND CodCli = ${Number(visit.CodCli)} AND CAST(DATEADD(hour, -3, DataHora) AS date) = CAST(DATEADD(hour, -3, ${visit.DataHora}) AS date))
          )
        ORDER BY CASE WHEN VisitaId = ${id} THEN 0 ELSE 1 END, DataHora DESC
      `
      const matchedEv = evRows[0]
      if (!matchedEv) {
        return NextResponse.json({
          sucesso: false,
          requerEvolucao: true,
          mensagem: 'Para marcar como realizada, primeiro registre e salve a evolução clínica deste paciente na ficha.',
        }, { status: 409 })
      }
      await prisma.$transaction(async tx => {
        if (matchedEv.VisitaId == null) {
          await tx.$executeRaw`UPDATE AtendimentoClinicoEvolucao SET VisitaId = ${id} WHERE EvolucaoId = ${Number(matchedEv.EvolucaoId)} AND VisitaId IS NULL`
        }
        await tx.$executeRaw`
          UPDATE AtendimentoClinicoVisita
          SET Status = N'REALIZADA', FinalizadoEm = COALESCE(FinalizadoEm, SYSUTCDATETIME()), MotivoStatus = NULL
          WHERE VisitaId = ${id} AND ExcluidoEm IS NULL
        `
        await tx.$executeRaw`DELETE FROM AtendimentoClinicoRascunho WHERE VisitaId = ${id}`
        await tx.$executeRaw`
          INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
          VALUES (${userId}, N'VISITA_CONCLUIDA', N'VISITA', ${String(id)}, ${Number(visit.CodCli)}, ${`Concluída e vinculada à evolução #${matchedEv.EvolucaoId}`})
        `
      })
      return NextResponse.json({
        sucesso: true,
        evolucaoId: Number(matchedEv.EvolucaoId),
        mensagem: `Visita marcada como realizada e vinculada à evolução clínica #${matchedEv.EvolucaoId}.`,
      })
    }

    if (body.acao === 'convite_whatsapp') {
      const visits = await prisma.$queryRaw<Array<{ VisitaId: number; CodCli: number; EnfermeiraCodUsu: number; TokenConfirmacao: string | null }>>`
        SELECT TOP 1 VisitaId, CodCli, EnfermeiraCodUsu, TokenConfirmacao FROM AtendimentoClinicoVisita WHERE VisitaId = ${id} AND ExcluidoEm IS NULL
      `
      const visit = visits[0]
      if (!visit) return NextResponse.json({ sucesso: false, mensagem: 'Visita não encontrada' }, { status: 404 })
      if (!hasPrivilegedAccess(request) && Number(visit.EnfermeiraCodUsu) !== userId) {
        return NextResponse.json({ sucesso: false, mensagem: 'Você só pode enviar convites das suas próprias visitas' }, { status: 403 })
      }
      const token = visit.TokenConfirmacao || randomBytes(16).toString('hex')
      await prisma.$transaction(async tx => {
        await tx.$executeRaw`
          UPDATE AtendimentoClinicoVisita
          SET TokenConfirmacao = ${token}, ConviteWhatsAppEm = SYSUTCDATETIME()
          WHERE VisitaId = ${id} AND ExcluidoEm IS NULL
        `
        await tx.$executeRaw`
          INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
          VALUES (${userId}, N'VISITA_CONVITE_WHATSAPP', N'VISITA', ${String(id)}, ${Number(visit.CodCli)}, N'Link de confirmação gerado/enviado via WhatsApp')
        `
      })
      return NextResponse.json({ sucesso: true, token })
    }

    if (body.dataHora !== undefined) {
      const settings = await getClinicalSettings()
      const isAdmin = hasPrivilegedAccess(request)
      const ignorarIntervalo = body.ignorarIntervalo === true
      const dataHora = new Date(body.dataHora)
      if (!Number.isFinite(dataHora.getTime())) return NextResponse.json({ sucesso: false, mensagem: 'Data e horário inválidos' }, { status: 400 })
      if (settings.bloquearHorarioPassado && dataHora.getTime() <= Date.now()) {
        return NextResponse.json({ sucesso: false, mensagem: 'Escolha um horário futuro para a visita (bloqueio de horário passado ativo nas configurações).' }, { status: 400 })
      }
      const visits = await prisma.$queryRaw<Array<{ VisitaId: number; CodCli: number; EnfermeiraCodUsu: number; Status: string; DataHora: Date; Bairro: string | null }>>`
        SELECT TOP 1 v.VisitaId, v.CodCli, v.EnfermeiraCodUsu, v.Status, v.DataHora, c.Bairro
        FROM AtendimentoClinicoVisita v
        LEFT JOIN CLIENTEs c ON c.CodCli = v.CodCli
        WHERE v.VisitaId = ${id} AND v.ExcluidoEm IS NULL
      `
      const visit = visits[0]
      if (!visit) return NextResponse.json({ sucesso: false, mensagem: 'Visita não encontrada' }, { status: 404 })
      if (!isAdmin && Number(visit.EnfermeiraCodUsu) !== userId) {
        return NextResponse.json({ sucesso: false, mensagem: 'Você só pode remarcar suas próprias visitas' }, { status: 403 })
      }
      if (!['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO', 'NAO_REALIZADA'].includes(visit.Status)) {
        return NextResponse.json({ sucesso: false, mensagem: 'Esta visita não permite remarcação.' }, { status: 400 })
      }
      if (settings.exigirEscalaAtiva && !await hasScaleForPatientOnDate(Number(visit.CodCli), dataHora)) {
        return NextResponse.json({ sucesso: false, mensagem: 'O idoso não possui escala ativa para receber esta visita nesta data (regra ativa nas configurações).' }, { status: 400 })
      }
      const nextStatus = visit.Status === 'CONFIRMADA' && !isVisitOverdue(visit.Status, visit.DataHora) ? 'CONFIRMADA' : 'PENDENTE'
      const newToken = randomBytes(16).toString('hex')
      const result = await prisma.$transaction(async transaction => {
        const conflict = await checkNurseVisitIntervalConflict({
          tx: transaction,
          nurseId: Number(visit.EnfermeiraCodUsu),
          targetDate: dataHora,
          targetNeighborhood: visit.Bairro,
          excludeVisitId: id,
          settings,
          isAdmin,
        })
        if (conflict.hasConflict && !(ignorarIntervalo && conflict.canOverride)) {
          return { conflict }
        }
        await transaction.$executeRaw`
          UPDATE AtendimentoClinicoVisita
          SET DataHora = ${dataHora}, Status = ${nextStatus}, IniciadoEm = NULL, FinalizadoEm = NULL,
              MotivoStatus = NULL, RespostaCliente = NULL, RespostaClienteEm = NULL, ConviteWhatsAppEm = NULL,
              TokenConfirmacao = ${newToken}
          WHERE VisitaId = ${id} AND ExcluidoEm IS NULL
        `
        const auditDetail = `Remarcada de ${visit.Status} para ${nextStatus} (token rotacionado)${conflict.hasConflict ? ` · exceção ao intervalo de ${conflict.intervalMinutes} min` : ''}`
        await transaction.$executeRaw`
          INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
          VALUES (${userId}, N'VISITA_REMARCADA', N'VISITA', ${String(id)}, ${Number(visit.CodCli)}, ${auditDetail})
        `
        return { conflict: null }
      }, { isolationLevel: 'Serializable' })
      if (result.conflict) {
        return NextResponse.json(
          {
            sucesso: false,
            codigo: 'CONFLITO_INTERVALO',
            podeConfirmar: result.conflict.canOverride,
            intervaloMinutos: result.conflict.intervalMinutes,
            mensagem: result.conflict.message,
          },
          { status: 409 },
        )
      }
      return NextResponse.json({ sucesso: true })
    }

    if (body.acao === 'iniciar') {
      const settings = await getClinicalSettings()
      const visits = await prisma.$queryRaw<Array<{ CodCli: number; EnfermeiraCodUsu: number; Status: string; DataHora: Date }>>`
        SELECT TOP 1 CodCli, EnfermeiraCodUsu, Status, DataHora FROM AtendimentoClinicoVisita WHERE VisitaId = ${id} AND ExcluidoEm IS NULL
      `
      const visit = visits[0]
      if (!visit) return NextResponse.json({ sucesso: false, mensagem: 'Visita não encontrada' }, { status: 404 })
      if (!hasPrivilegedAccess(request) && Number(visit.EnfermeiraCodUsu) !== userId) return NextResponse.json({ sucesso: false, mensagem: 'Você só pode iniciar suas próprias visitas' }, { status: 403 })
      if (settings.bloquearAcaoVisitaDataAnterior && isVisitOverdue(visit.Status, visit.DataHora)) {
        return NextResponse.json({ sucesso: false, mensagem: 'Esta visita é de uma data anterior. É obrigatório remarcar, marcar como não realizada ou cancelar (regra ativa nas configurações).' }, { status: 400 })
      }
      if (visit.Status !== 'CONFIRMADA') return NextResponse.json({ sucesso: false, mensagem: 'Confirme a visita antes de iniciar o atendimento' }, { status: 400 })
      const started = await prisma.$transaction(async tx => {
        const affected = await tx.$executeRaw`
          UPDATE AtendimentoClinicoVisita
          SET Status = N'EM_ATENDIMENTO', IniciadoEm = SYSUTCDATETIME()
          WHERE VisitaId = ${id} AND Status = N'CONFIRMADA' AND ExcluidoEm IS NULL
        `
        if (affected < 1) return false
        await tx.$executeRaw`
          INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
          VALUES (${userId}, N'VISITA_INICIADA', N'VISITA', ${String(id)}, ${Number(visit.CodCli)}, N'Atendimento iniciado pela profissional')
        `
        return true
      })
      if (!started) return NextResponse.json({ sucesso: false, mensagem: 'Esta visita já foi alterada por outra ação.' }, { status: 409 })
      return NextResponse.json({ sucesso: true })
    }

    const settings = await getClinicalSettings()
    const status = String(body.status || '').trim().toUpperCase()
    const motivo = String(body.motivo || '').trim().slice(0, 300) || null
    if (!['PENDENTE', 'CONFIRMADA', 'CANCELADA', 'NAO_REALIZADA', 'REALIZADA'].includes(status)) {
      return NextResponse.json({ sucesso: false, mensagem: 'Atualização inválida' }, { status: 400 })
    }
    const visits = await prisma.$queryRaw<Array<{ CodCli: number; EnfermeiraCodUsu: number; Status: string; DataHora: Date }>>`
      SELECT TOP 1 CodCli, EnfermeiraCodUsu, Status, DataHora FROM AtendimentoClinicoVisita WHERE VisitaId = ${id} AND ExcluidoEm IS NULL
    `
    if (!visits.length) return NextResponse.json({ sucesso: false, mensagem: 'Visita não encontrada' }, { status: 404 })
    const visit = visits[0]!
    if (!hasPrivilegedAccess(request) && Number(visit.EnfermeiraCodUsu) !== userId) {
      return NextResponse.json({ sucesso: false, mensagem: 'Você só pode atualizar suas próprias visitas' }, { status: 403 })
    }
    if (status === 'CONFIRMADA') {
      if (settings.bloquearAcaoVisitaDataAnterior && isVisitOverdue(visit.Status, visit.DataHora)) {
        return NextResponse.json({ sucesso: false, mensagem: 'Esta visita é de uma data anterior. É obrigatório remarcar, marcar como não realizada ou cancelar (regra ativa nas configurações).' }, { status: 400 })
      }
      if (visit.Status !== 'PENDENTE') {
        return NextResponse.json({ sucesso: false, mensagem: 'Apenas visitas pendentes podem ser confirmadas.' }, { status: 400 })
      }
    } else if (status === 'CANCELADA' || status === 'NAO_REALIZADA') {
      if (!['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO'].includes(visit.Status)) {
        return NextResponse.json({ sucesso: false, mensagem: 'Esta visita não permite essa alteração de status.' }, { status: 400 })
      }
    } else {
      return NextResponse.json({ sucesso: false, mensagem: 'Esta visita não permite essa alteração de status.' }, { status: 400 })
    }

    const auditAction = status === 'CONFIRMADA' ? 'VISITA_CONFIRMADA' : status === 'NAO_REALIZADA' ? 'VISITA_NAO_REALIZADA' : 'VISITA_CANCELADA'
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`
        UPDATE AtendimentoClinicoVisita
        SET Status = ${status}, MotivoStatus = ${motivo},
            RespostaCliente = CASE WHEN ${status} IN (N'CANCELADA', N'NAO_REALIZADA') AND RespostaCliente = N'SOLICITOU_ALTERACAO' THEN N'ATENDIDA_SOLICITACAO' ELSE RespostaCliente END
        WHERE VisitaId = ${id} AND ExcluidoEm IS NULL
      `
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${userId}, ${auditAction}, N'VISITA', ${String(id)}, ${Number(visit.CodCli)}, ${motivo})
      `
    })
    return NextResponse.json({ sucesso: true })
  } catch (error) {
    console.error('Falha ao atualizar visita clínica', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível atualizar a visita' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireDeletePermission(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const id = Number(params.id)
    const userId = Number(request.headers.get('x-user-id'))
    if (!Number.isInteger(id) || id < 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Visita inválida.' }, { status: 400 })
    }
    let motivo: string | null = null
    try {
      const body = await request.json()
      motivo = String(body?.motivo || '').trim().slice(0, 300) || null
    } catch {
      motivo = String(request.nextUrl.searchParams.get('motivo') || '').trim().slice(0, 300) || null
    }

    const existing = await prisma.$queryRaw<Array<{ VisitaId: number; CodCli: number; EnfermeiraCodUsu: number; Status: string; DataHora: Date }>>`
      SELECT TOP 1 VisitaId, CodCli, EnfermeiraCodUsu, Status, DataHora
      FROM AtendimentoClinicoVisita
      WHERE VisitaId = ${id} AND ExcluidoEm IS NULL
    `
    const visit = existing[0]
    if (!visit) return NextResponse.json({ sucesso: false, mensagem: 'Visita não encontrada.' }, { status: 404 })
    if (!hasPrivilegedAccess(request) && Number(visit.EnfermeiraCodUsu) !== userId) {
      return NextResponse.json({ sucesso: false, mensagem: 'Você só pode excluir suas próprias visitas.' }, { status: 403 })
    }

    const detailText = `Visita #${id} (${visit.Status}) arquivada (soft-delete)${motivo ? ` · Motivo: ${motivo}` : ''}`.slice(0, 480)
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`UPDATE AtendimentoClinicoEvolucao SET VisitaId = NULL WHERE VisitaId = ${id}`
      await tx.$executeRaw`UPDATE AtendimentoClinicoIntercorrencia SET VisitaId = NULL WHERE VisitaId = ${id}`
      await tx.$executeRaw`DELETE FROM AtendimentoClinicoRascunho WHERE VisitaId = ${id}`
      await tx.$executeRaw`
        UPDATE AtendimentoClinicoVisita
        SET ExcluidoEm = SYSUTCDATETIME(), ExcluidoPor = ${userId}, MotivoExclusao = ${motivo || 'Excluída pela administração'}, TokenConfirmacao = NULL
        WHERE VisitaId = ${id} AND ExcluidoEm IS NULL
      `
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${userId}, N'VISITA_EXCLUIDA', N'VISITA', ${String(id)}, ${Number(visit.CodCli)}, ${detailText})
      `
    })
    return NextResponse.json({ sucesso: true, mensagem: 'Visita excluída com registro preservado em auditoria.' })
  } catch (error) {
    console.error('Falha ao excluir visita clínica', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível excluir a visita.' }, { status: 500 })
  }
}
