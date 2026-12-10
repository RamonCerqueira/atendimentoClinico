export type VisitIntervalMode = 'LIVRE' | 'AVISO' | 'BLOQUEIO'

export type ClinicalSettings = {
  // Agenda, marcação e remarcação (por padrão, todas as travas ficam LIBERADAS)
  modoIntervaloVisitas: VisitIntervalMode
  intervaloVisitasMinutos: number
  intervaloMesmoBairroMinutos: number | null
  permitirExcecaoAdminIntervalo: boolean
  bloquearHorarioPassado: boolean
  exigirEscalaAtiva: boolean
  exigirMesmoBairroLote: boolean
  bloquearAcaoVisitaDataAnterior: boolean
  restringirPacientesCarteiraEnfermeira: boolean

  // WhatsApp & página pública de confirmação
  whatsappCentral: string
  mensagemConviteWhatsapp: string
  duracaoCalendarioMinutos: number

  // Prazos de alertas e pendências
  alertaRevisaoPlanoDias: number
  alertaFimEscalaDias: number
  alertaProximasVisitasHoras: number

  // Prontuário / impressão
  rodapeProntuario: string
}

export const DEFAULT_WHATSAPP_INVITE_TEMPLATE = [
  '{saudacao}',
  'A equipe de enfermagem da *Cuida e Amor* agendou uma visita clínica para *{paciente}*.',
  '📅 *Data:* {data} às {hora}',
  '👩‍⚕️ *Enfermeira:* {enfermeira}',
  '',
  'Por favor, confirme ou responda ao agendamento clicando no link abaixo:',
  '{link}',
].join('\n')

export const DEFAULT_CLINICAL_SETTINGS: ClinicalSettings = {
  modoIntervaloVisitas: 'LIVRE',
  intervaloVisitasMinutos: 90,
  intervaloMesmoBairroMinutos: null,
  permitirExcecaoAdminIntervalo: true,
  bloquearHorarioPassado: false,
  exigirEscalaAtiva: false,
  exigirMesmoBairroLote: false,
  bloquearAcaoVisitaDataAnterior: false,
  restringirPacientesCarteiraEnfermeira: false,

  whatsappCentral: '',
  mensagemConviteWhatsapp: DEFAULT_WHATSAPP_INVITE_TEMPLATE,
  duracaoCalendarioMinutos: 60,

  alertaRevisaoPlanoDias: 14,
  alertaFimEscalaDias: 30,
  alertaProximasVisitasHoras: 24,

  rodapeProntuario: 'Cuida e Amor · Atendimento Clínico Domiciliar',
}

export const CLINICAL_SETTING_LABELS: Record<keyof ClinicalSettings, string> = {
  modoIntervaloVisitas: 'Regra de intervalo entre visitas',
  intervaloVisitasMinutos: 'Intervalo entre visitas (min)',
  intervaloMesmoBairroMinutos: 'Intervalo no mesmo bairro (min)',
  permitirExcecaoAdminIntervalo: 'Exceção de intervalo para admin',
  bloquearHorarioPassado: 'Bloquear horário passado',
  exigirEscalaAtiva: 'Exigir escala ativa no SoftCare',
  exigirMesmoBairroLote: 'Restringir lote ao mesmo bairro',
  bloquearAcaoVisitaDataAnterior: 'Bloquear iniciar/confirmar visita vencida',
  restringirPacientesCarteiraEnfermeira: 'Restringir busca à carteira da enfermeira',
  whatsappCentral: 'WhatsApp da Central Cuida e Amor',
  mensagemConviteWhatsapp: 'Modelo de mensagem WhatsApp',
  duracaoCalendarioMinutos: 'Duração padrão no lembrete (.ics)',
  alertaRevisaoPlanoDias: 'Alerta de revisão do plano (dias)',
  alertaFimEscalaDias: 'Alerta de término de escala (dias)',
  alertaProximasVisitasHoras: 'Janela de próximas visitas (horas)',
  rodapeProntuario: 'Rodapé institucional do prontuário',
}

export function normalizeNeighborhoodKey(value?: string | null): string {
  const normalized = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleUpperCase('pt-BR')
  return normalized === 'BAIRRO NAO INFORMADO' ? '' : normalized
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(min, Math.min(max, Math.round(parsed)))
}

export function sanitizeSettingsInput(input: Partial<Record<keyof ClinicalSettings, unknown>>, base: ClinicalSettings = DEFAULT_CLINICAL_SETTINGS): ClinicalSettings {
  const rawMode = String(input.modoIntervaloVisitas ?? base.modoIntervaloVisitas).trim().toUpperCase()
  const modoIntervaloVisitas: VisitIntervalMode =
    rawMode === 'AVISO' || rawMode === 'BLOQUEIO' || rawMode === 'LIVRE'
      ? rawMode
      : base.modoIntervaloVisitas

  const intervaloVisitasMinutos = clampInt(input.intervaloVisitasMinutos, 0, 240, base.intervaloVisitasMinutos)

  let intervaloMesmoBairroMinutos: number | null = base.intervaloMesmoBairroMinutos
  if (input.intervaloMesmoBairroMinutos !== undefined) {
    if (input.intervaloMesmoBairroMinutos === null || String(input.intervaloMesmoBairroMinutos).trim() === '') {
      intervaloMesmoBairroMinutos = null
    } else {
      intervaloMesmoBairroMinutos = clampInt(input.intervaloMesmoBairroMinutos, 0, 240, intervaloVisitasMinutos)
    }
  }

  const boolVal = (value: unknown, fallback: boolean): boolean => {
    if (typeof value === 'boolean') return value
    if (value === 'true' || value === '1' || value === 1) return true
    if (value === 'false' || value === '0' || value === 0) return false
    return fallback
  }

  const rawCentralWa = input.whatsappCentral !== undefined ? String(input.whatsappCentral ?? '') : base.whatsappCentral
  const whatsappCentral = rawCentralWa.replace(/\D/g, '').slice(0, 15)

  const rawTemplate = input.mensagemConviteWhatsapp !== undefined
    ? String(input.mensagemConviteWhatsapp ?? '').trim().slice(0, 2000)
    : base.mensagemConviteWhatsapp
  const mensagemConviteWhatsapp = rawTemplate || DEFAULT_WHATSAPP_INVITE_TEMPLATE

  const rawFooter = input.rodapeProntuario !== undefined
    ? String(input.rodapeProntuario ?? '').trim().slice(0, 240)
    : base.rodapeProntuario
  const rodapeProntuario = rawFooter || DEFAULT_CLINICAL_SETTINGS.rodapeProntuario

  return {
    modoIntervaloVisitas,
    intervaloVisitasMinutos,
    intervaloMesmoBairroMinutos,
    permitirExcecaoAdminIntervalo: boolVal(input.permitirExcecaoAdminIntervalo, base.permitirExcecaoAdminIntervalo),
    bloquearHorarioPassado: boolVal(input.bloquearHorarioPassado, base.bloquearHorarioPassado),
    exigirEscalaAtiva: boolVal(input.exigirEscalaAtiva, base.exigirEscalaAtiva),
    exigirMesmoBairroLote: boolVal(input.exigirMesmoBairroLote, base.exigirMesmoBairroLote),
    bloquearAcaoVisitaDataAnterior: boolVal(input.bloquearAcaoVisitaDataAnterior, base.bloquearAcaoVisitaDataAnterior),
    restringirPacientesCarteiraEnfermeira: boolVal(input.restringirPacientesCarteiraEnfermeira, base.restringirPacientesCarteiraEnfermeira),

    whatsappCentral,
    mensagemConviteWhatsapp,
    duracaoCalendarioMinutos: clampInt(input.duracaoCalendarioMinutos, 15, 240, base.duracaoCalendarioMinutos),

    alertaRevisaoPlanoDias: clampInt(input.alertaRevisaoPlanoDias, 1, 90, base.alertaRevisaoPlanoDias),
    alertaFimEscalaDias: clampInt(input.alertaFimEscalaDias, 1, 90, base.alertaFimEscalaDias),
    alertaProximasVisitasHoras: clampInt(input.alertaProximasVisitasHoras, 1, 168, base.alertaProximasVisitasHoras),

    rodapeProntuario,
  }
}

export function getEffectiveVisitIntervalMinutes(
  settings: Pick<ClinicalSettings, 'intervaloVisitasMinutos' | 'intervaloMesmoBairroMinutos'>,
  sameNeighborhood: boolean,
): number {
  if (sameNeighborhood && settings.intervaloMesmoBairroMinutos !== null) {
    return settings.intervaloMesmoBairroMinutos
  }
  return settings.intervaloVisitasMinutos
}
