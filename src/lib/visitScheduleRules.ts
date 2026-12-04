export const VISIT_OVERDUE_GRACE_MS = 2 * 60 * 60 * 1000 // 2 horas de tolerância no mesmo dia
export const OPEN_VISIT_STATUSES = ['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO'] as const

const brazilDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function visitBrazilDateKey(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return brazilDateFormatter.format(date)
}

/**
 * Converte uma data YYYY-MM-DD (horário oficial de Brasília, UTC-3) para o instante UTC de início do dia (00:00:00-03:00 = 03:00:00Z).
 */
export function brazilDayStartUtc(dateKey: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null
  const date = new Date(`${dateKey}T00:00:00-03:00`)
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * Converte uma data YYYY-MM-DD (Brasília) para o instante UTC exclusivo do fim do dia (dia seguinte 00:00:00-03:00).
 */
export function brazilDayEndExclusiveUtc(dateKey: string): Date | null {
  const start = brazilDayStartUtc(dateKey)
  if (!start) return null
  return new Date(start.getTime() + 24 * 60 * 60 * 1000)
}

export function isVisitPastDay(dataHora: Date | string, now: Date = new Date()): boolean {
  const visitKey = visitBrazilDateKey(dataHora)
  const todayKey = visitBrazilDateKey(now)
  if (!visitKey || !todayKey) return false
  return visitKey < todayKey
}

/**
 * Regra Opção A:
 * Uma visita aberta (PENDENTE, CONFIRMADA ou EM_ATENDIMENTO) está vencida / fora do horário quando:
 *  - A data da visita é anterior ao dia de hoje (não realizada na data), OU
 *  - Passaram mais de 2 horas do horário agendado no mesmo dia sem conclusão.
 */
export function isVisitOverdue(status: string, dataHora: Date | string, now: Date = new Date()): boolean {
  if (!OPEN_VISIT_STATUSES.includes(status as (typeof OPEN_VISIT_STATUSES)[number])) return false
  const date = dataHora instanceof Date ? dataHora : new Date(dataHora)
  if (Number.isNaN(date.getTime())) return false
  if (isVisitPastDay(date, now)) return true
  return now.getTime() - date.getTime() > VISIT_OVERDUE_GRACE_MS
}

export type EffectiveVisitStatus =
  | 'PENDENTE'
  | 'CONFIRMADA'
  | 'EM_ATENDIMENTO'
  | 'REALIZADA'
  | 'CANCELADA'
  | 'NAO_REALIZADA'
  | 'VENCIDA'

export function getEffectiveVisitStatus(status: string, dataHora: Date | string, now: Date = new Date()): EffectiveVisitStatus {
  if (isVisitOverdue(status, dataHora, now)) return 'VENCIDA'
  if (status === 'NAO_REALIZADA') return 'NAO_REALIZADA'
  if (status === 'REALIZADA') return 'REALIZADA'
  if (status === 'CANCELADA') return 'CANCELADA'
  if (status === 'EM_ATENDIMENTO') return 'EM_ATENDIMENTO'
  if (status === 'CONFIRMADA') return 'CONFIRMADA'
  return 'PENDENTE'
}

export function getVisitStatusLabel(status: string, dataHora: Date | string, now: Date = new Date()): string {
  if (isVisitOverdue(status, dataHora, now)) {
    return isVisitPastDay(dataHora, now) ? 'Não realizada na data' : 'Fora do horário'
  }
  switch (status) {
    case 'PENDENTE': return 'Aguardando confirmação'
    case 'CONFIRMADA': return 'Confirmada'
    case 'EM_ATENDIMENTO': return 'Em atendimento'
    case 'REALIZADA': return 'Realizada'
    case 'CANCELADA': return 'Cancelada'
    case 'NAO_REALIZADA': return 'Não realizada'
    default: return status
  }
}

export function isVisitMissedOrOverdue(status: string, dataHora: Date | string, now: Date = new Date()): boolean {
  return status === 'NAO_REALIZADA' || isVisitOverdue(status, dataHora, now)
}
