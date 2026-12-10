import { randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { hasPrivilegedAccess, requireActiveClinicalAccess } from '@/lib/profileAccess'
import { hasScaleForPatientOnDate } from '@/lib/clinicalPatientEligibility'
import {
  getClinicalSettings,
  getEffectiveVisitIntervalMinutes,
  normalizeNeighborhoodKey,
} from '@/lib/clinicalSettings'
import { checkNurseVisitIntervalConflict, IntervalConflictResult } from '@/lib/visitIntervalCheck'
import { Prisma } from '@/generated/client'

export const dynamic = 'force-dynamic'
export const revalidate = 0

type BatchVisitInput = { codCli: number; dataHora: string }

class BatchIntervalConflictError extends Error {
  conflict: Extract<IntervalConflictResult, { hasConflict: true }>
  constructor(conflict: Extract<IntervalConflictResult, { hasConflict: true }>) {
    super(conflict.message)
    this.conflict = conflict
  }
}

export async function POST(request: NextRequest) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied

  try {
    await ensureAtendimentoClinicoTables()
    const settings = await getClinicalSettings()
    const isAdmin = hasPrivilegedAccess(request)
    const body = await request.json()
    const ignorarIntervalo = body.ignorarIntervalo === true
    const requested: BatchVisitInput[] = Array.isArray(body.visitas) ? body.visitas : []
    if (requested.length < 2 || requested.length > 50) {
      return NextResponse.json({ sucesso: false, mensagem: 'Selecione entre 2 e 50 idosos para o agendamento em lote' }, { status: 400 })
    }

    const visits = requested.map(item => ({ codCli: Number(item.codCli), dataHora: new Date(item.dataHora) }))
    if (visits.some(item => !Number.isInteger(item.codCli) || item.codCli < 1 || !Number.isFinite(item.dataHora.getTime()))) {
      return NextResponse.json({ sucesso: false, mensagem: 'Cada idoso precisa ter uma data e um horário válidos' }, { status: 400 })
    }
    if (settings.bloquearHorarioPassado && visits.some(item => item.dataHora.getTime() <= Date.now())) {
      return NextResponse.json({ sucesso: false, mensagem: 'Cada idoso precisa ter uma data e um horário futuros válidos (bloqueio de horário passado ativo nas configurações).' }, { status: 400 })
    }
    const visitDays = new Set(visits.map(item => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(item.dataHora)))
    if (visitDays.size !== 1) return NextResponse.json({ sucesso: false, mensagem: 'As visitas de um lote precisam ser agendadas para o mesmo dia' }, { status: 400 })
    if (new Set(visits.map(item => item.codCli)).size !== visits.length) {
      return NextResponse.json({ sucesso: false, mensagem: 'O mesmo idoso não pode aparecer mais de uma vez no lote' }, { status: 400 })
    }

    const userId = Number(request.headers.get('x-user-id'))
    let nurseId = userId
    if (isAdmin) {
      nurseId = Number(body.enfermeiraCodUsu)
      if (!Number.isInteger(nurseId) || nurseId < 1) {
        return NextResponse.json({ sucesso: false, mensagem: 'Selecione uma enfermeira habilitada para as visitas' }, { status: 400 })
      }
      const permitted = await prisma.$queryRaw<any[]>`
        SELECT TOP 1 CodUsu FROM Senha
        WHERE CodUsu = ${nurseId} AND (UPPER(LTRIM(RTRIM(ISNULL(Op106, '')))) = 'X' OR AtendimentoClinico = 1)
      `
      if (!permitted.length) return NextResponse.json({ sucesso: false, mensagem: 'A profissional selecionada não está habilitada para visitas' }, { status: 400 })
    }

    const patientIds = visits.map(item => item.codCli)
    const patients = await prisma.$queryRaw<Array<{ CodCli: number; Bairro: string | null }>>(
      Prisma.sql`SELECT CodCli, Bairro FROM CLIENTEs WHERE CodCli IN (${Prisma.join(patientIds)})`,
    )
    const hoodByPatient = new Map(patients.map(p => [Number(p.CodCli), p.Bairro]))
    if (patientIds.some(id => !hoodByPatient.has(id))) {
      return NextResponse.json({ sucesso: false, mensagem: 'Um ou mais idosos não foram encontrados' }, { status: 404 })
    }

    const neighborhoods = new Set(patients.map(patient => normalizeNeighborhoodKey(patient.Bairro)))
    if (settings.exigirMesmoBairroLote && neighborhoods.size !== 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Um lote só pode incluir idosos do mesmo bairro (regra ativa nas configurações).' }, { status: 400 })
    }

    // Validação interna do intervalo entre os itens do próprio lote (apenas quando modo != LIVRE)
    if (settings.modoIntervaloVisitas !== 'LIVRE') {
      const canOverrideInternal =
        settings.modoIntervaloVisitas === 'AVISO'
          ? true
          : isAdmin && settings.permitirExcecaoAdminIntervalo
      if (!(ignorarIntervalo && canOverrideInternal)) {
        const ordered = [...visits].sort((a, b) => a.dataHora.getTime() - b.dataHora.getTime())
        for (let index = 1; index < ordered.length; index += 1) {
          const previous = ordered[index - 1]!
          const current = ordered[index]!
          const prevHood = normalizeNeighborhoodKey(hoodByPatient.get(previous.codCli))
          const currHood = normalizeNeighborhoodKey(hoodByPatient.get(current.codCli))
          const sameHood = Boolean(prevHood && currHood && prevHood === currHood)
          const requiredMin = getEffectiveVisitIntervalMinutes(settings, sameHood)
          if (requiredMin > 0 && current.dataHora.getTime() - previous.dataHora.getTime() < requiredMin * 60 * 1000) {
            return NextResponse.json(
              {
                sucesso: false,
                codigo: 'CONFLITO_INTERVALO',
                podeConfirmar: canOverrideInternal,
                intervaloMinutos: requiredMin,
                mensagem: `Os horários do lote estão com menos de ${requiredMin} minutos de intervalo entre si.`,
              },
              { status: 409 },
            )
          }
        }
      }
    }

    if (settings.exigirEscalaAtiva) {
      for (const visit of visits) {
        if (!await hasScaleForPatientOnDate(visit.codCli, visit.dataHora)) {
          return NextResponse.json({ sucesso: false, mensagem: `O idoso #${visit.codCli} não possui escala ativa e equipe atribuída na data escolhida (regra ativa nas configurações).` }, { status: 400 })
        }
      }
    }

    let created: any[]
    try {
      created = await prisma.$transaction(async transaction => {
        const results = []
        for (const visit of visits) {
          const conflict = await checkNurseVisitIntervalConflict({
            tx: transaction,
            nurseId,
            targetDate: visit.dataHora,
            targetNeighborhood: hoodByPatient.get(visit.codCli),
            settings,
            isAdmin,
          })
          if (conflict.hasConflict && !(ignorarIntervalo && conflict.canOverride)) {
            throw new BatchIntervalConflictError(conflict)
          }
          const token = randomBytes(16).toString('hex')
          const inserted = await transaction.$queryRaw<any[]>`
            INSERT INTO AtendimentoClinicoVisita (CodCli, EnfermeiraCodUsu, DataHora, TokenConfirmacao)
            OUTPUT INSERTED.VisitaId, INSERTED.CodCli, INSERTED.DataHora, INSERTED.Status, INSERTED.TokenConfirmacao
            VALUES (${visit.codCli}, ${nurseId}, ${visit.dataHora}, ${token})
          `
          results.push(inserted[0])
          const detail = conflict.hasConflict
            ? `Agendamento em lote (exceção ao intervalo de ${conflict.intervalMinutes} min)`
            : 'Agendamento em lote'
          await transaction.$executeRaw`
            INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
            VALUES (${userId}, N'VISITA_AGENDADA', N'VISITA', ${String(inserted[0].VisitaId)}, ${visit.codCli}, ${detail})
          `
        }
        return results
      }, { isolationLevel: 'Serializable' })
    } catch (error) {
      if (error instanceof BatchIntervalConflictError) {
        return NextResponse.json(
          {
            sucesso: false,
            codigo: 'CONFLITO_INTERVALO',
            podeConfirmar: error.conflict.canOverride,
            intervaloMinutos: error.conflict.intervalMinutes,
            mensagem: error.conflict.message,
          },
          { status: 409 },
        )
      }
      throw error
    }

    return NextResponse.json({ sucesso: true, visitas: created }, { status: 201 })
  } catch (error) {
    console.error('Falha ao criar lote de visitas clínicas', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível agendar as visitas selecionadas' }, { status: 500 })
  }
}
