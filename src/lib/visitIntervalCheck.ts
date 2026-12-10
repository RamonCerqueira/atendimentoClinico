import {
  ClinicalSettings,
  getEffectiveVisitIntervalMinutes,
  normalizeNeighborhoodKey,
} from '@/lib/clinicalSettingsShared'

export type IntervalConflictResult =
  | { hasConflict: false }
  | {
      hasConflict: true
      canOverride: boolean
      intervalMinutes: number
      sameNeighborhood: boolean
      conflictingVisitId: number
      conflictingPatient: string
      conflictingDateTime: Date
      message: string
    }

type TxLike = {
  $queryRaw: <T = unknown>(query: TemplateStringsArray, ...values: unknown[]) => Promise<T>
}

/**
 * Avalia conflito de intervalo para uma enfermeira considerando as configurações salvas pelo admin:
 * - modoIntervaloVisitas === 'LIVRE': nunca gera conflito.
 * - modoIntervaloVisitas === 'AVISO': alerta conflito e permite confirmar (canOverride = true para qualquer usuário).
 * - modoIntervaloVisitas === 'BLOQUEIO': bloqueia conflito (canOverride = true apenas para admin se permitirExcecaoAdminIntervalo = true).
 */
export async function checkNurseVisitIntervalConflict(params: {
  tx: TxLike
  nurseId: number
  targetDate: Date
  targetNeighborhood?: string | null
  excludeVisitId?: number | null
  settings: ClinicalSettings
  isAdmin: boolean
}): Promise<IntervalConflictResult> {
  const { tx, nurseId, targetDate, targetNeighborhood, excludeVisitId, settings, isAdmin } = params

  if (settings.modoIntervaloVisitas === 'LIVRE') {
    return { hasConflict: false }
  }

  const maxMinutes = Math.max(
    settings.intervaloVisitasMinutos,
    settings.intervaloMesmoBairroMinutos ?? settings.intervaloVisitasMinutos,
  )
  if (maxMinutes <= 0) {
    return { hasConflict: false }
  }

  const maxSeconds = maxMinutes * 60
  const excludeId = excludeVisitId && excludeVisitId > 0 ? excludeVisitId : 0

  const candidates = await tx.$queryRaw<Array<{
    VisitaId: number
    DataHora: Date
    Bairro: string | null
    NomePaciente: string | null
  }>>`
    SELECT v.VisitaId, v.DataHora, c.Bairro, COALESCE(NULLIF(LTRIM(RTRIM(c.Cliente)), ''), c.Razao) AS NomePaciente
    FROM AtendimentoClinicoVisita v WITH (UPDLOCK, HOLDLOCK)
    LEFT JOIN CLIENTEs c ON c.CodCli = v.CodCli
    WHERE v.EnfermeiraCodUsu = ${nurseId}
      AND (${excludeId} = 0 OR v.VisitaId <> ${excludeId})
      AND v.ExcluidoEm IS NULL
      AND v.Status IN (N'PENDENTE', N'CONFIRMADA', N'EM_ATENDIMENTO')
      AND v.DataHora > DATEADD(second, ${-maxSeconds}, ${targetDate})
      AND v.DataHora < DATEADD(second, ${maxSeconds}, ${targetDate})
    ORDER BY ABS(DATEDIFF(second, v.DataHora, ${targetDate})) ASC
  `

  const targetHood = normalizeNeighborhoodKey(targetNeighborhood)

  for (const row of candidates) {
    const rowHood = normalizeNeighborhoodKey(row.Bairro)
    const sameNeighborhood = Boolean(targetHood && rowHood && targetHood === rowHood)
    const requiredMinutes = getEffectiveVisitIntervalMinutes(settings, sameNeighborhood)
    if (requiredMinutes <= 0) continue

    const diffMs = Math.abs(new Date(row.DataHora).getTime() - targetDate.getTime())
    if (diffMs < requiredMinutes * 60 * 1000) {
      const canOverride =
        settings.modoIntervaloVisitas === 'AVISO'
          ? true
          : isAdmin && settings.permitirExcecaoAdminIntervalo

      const conflictTime = new Date(row.DataHora).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'America/Sao_Paulo',
      })
      const patientLabel = row.NomePaciente ? String(row.NomePaciente).trim() : `Visita #${row.VisitaId}`
      const scopeHint = sameNeighborhood && settings.intervaloMesmoBairroMinutos !== null
        ? ' (mesmo bairro)'
        : ''

      const message = `A enfermeira já tem uma visita com ${patientLabel} às ${conflictTime}, dentro do intervalo configurado de ${requiredMinutes} minutos${scopeHint}.`

      return {
        hasConflict: true,
        canOverride,
        intervalMinutes: requiredMinutes,
        sameNeighborhood,
        conflictingVisitId: Number(row.VisitaId),
        conflictingPatient: patientLabel,
        conflictingDateTime: new Date(row.DataHora),
        message,
      }
    }
  }

  return { hasConflict: false }
}
