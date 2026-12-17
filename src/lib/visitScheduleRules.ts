export const OPEN_VISIT_STATUSES = ['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO'] as const
export const OVERDUE_ELIGIBLE_STATUSES = ['PENDENTE', 'CONFIRMADA'] as const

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
 * Regra diária:
 * Uma visita ainda não iniciada (PENDENTE ou CONFIRMADA) está vencida
 * quando a data da visita é anterior ao dia atual (não realizada na data).
 * Visitas já iniciadas (EM_ATENDIMENTO) não vencem — ficam aguardando o
 * salvamento/conclusão da evolução clínica sem exigir remarcação.
 */
export function isVisitOverdue(status: string, dataHora: Date | string, now: Date = new Date()): boolean {
  if (!OVERDUE_ELIGIBLE_STATUSES.includes(status as (typeof OVERDUE_ELIGIBLE_STATUSES)[number])) return false
  const date = dataHora instanceof Date ? dataHora : new Date(dataHora)
  if (Number.isNaN(date.getTime())) return false
  return isVisitPastDay(date, now)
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
