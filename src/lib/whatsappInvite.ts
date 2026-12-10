export function extractDigits(raw: unknown): string {
  return String(raw ?? '').replace(/\D/g, '')
}

/**
 * Detecta placeholders legados da base SoftCare como 'Não Preenchido'
 * ou números fictícios no padrão 7199000<CodCli> / 7139000<CodCli>.
 */
export function isPlaceholderPhone(raw: unknown, codCli?: number | null): boolean {
  const text = String(raw ?? '').trim()
  if (!text) return true
  if (/n[aã]o\s*preenchido/i.test(text)) return true
  const digits = extractDigits(text)
  if (digits.length < 10 || digits.length > 13) return true
  if (/^(\d)\1+$/.test(digits)) return true
  const national = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits
  if (/^71[39]9000\d+$/.test(national)) return true
  if (codCli && Number.isInteger(codCli) && codCli > 0) {
    const codeStr = String(codCli)
    if (national.endsWith(`000${codeStr}`) || national.endsWith(`00${codeStr}`)) return true
  }
  return false
}

/**
 * Normaliza telefone brasileiro para formato WhatsApp E.164 sem '+' (ex: 5571988841039).
 * Adiciona o 9º dígito automaticamente em celulares antigos de 10 dígitos (DDD + [6-9]XXXXXXX).
 */
export function normalizeBrazilWhatsApp(raw: unknown, codCli?: number | null): string | null {
  if (isPlaceholderPhone(raw, codCli)) return null
  let digits = extractDigits(raw).replace(/^0+/, '')
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2)
  }
  if (digits.length === 10) {
    const ddd = digits.slice(0, 2)
    const rest = digits.slice(2)
    if (/^[6-9]/.test(rest)) {
      return `55${ddd}9${rest}`
    }
    return `55${ddd}${rest}`
  }
  if (digits.length === 11) {
    return `55${digits}`
  }
  return null
}

/**
 * Formata telefone brasileiro garantindo <= 14 caracteres para CLIENTEs.Tel2 (varchar(14)):
 *  - 11 dígitos -> "71 98884-1039" (13 chars)
 *  - 10 dígitos -> "71 8884-1039"  (12 chars)
 */
export function formatPhoneForClientesDb(raw: unknown): string | null {
  let digits = extractDigits(raw).replace(/^0+/, '')
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2)
  }
  if (digits.length === 11) {
    return `${digits.slice(0, 2)} ${digits.slice(2, 7)}-${digits.slice(7)}`
  }
  if (digits.length === 10) {
    return `${digits.slice(0, 2)} ${digits.slice(2, 6)}-${digits.slice(6)}`
  }
  return null
}

export function formatPhoneDisplay(waNumber: string | null | undefined): string | null {
  if (!waNumber) return null
  const local = waNumber.startsWith('55') ? waNumber.slice(2) : waNumber
  if (local.length === 11) return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`
  if (local.length === 10) return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`
  return waNumber
}

export type ResolvedVisitPhone = {
  phoneWa: string
  phoneDisplay: string
  source: 'responsavel' | 'paciente'
  targetCodCli: number
}

/**
 * Prioridade real validada no banco:
 * 1º Celular do Responsável (resp.Tel2) -> 2º Telefone do Responsável (resp.Tel)
 * 3º Celular do Paciente (c.Tel2)      -> 4º Telefone do Paciente (c.Tel)
 */
export function pickBestVisitPhone(input: {
  codCli: number
  cliTel?: string | null
  cliTel2?: string | null
  respCodCli?: number | null
  respTel?: string | null
  respTel2?: string | null
}): ResolvedVisitPhone | null {
  const candidates: Array<{ raw: string | null | undefined; source: 'responsavel' | 'paciente'; targetCodCli: number }> = []
  if (input.respCodCli && input.respCodCli > 0) {
    candidates.push({ raw: input.respTel2, source: 'responsavel', targetCodCli: input.respCodCli })
    candidates.push({ raw: input.respTel, source: 'responsavel', targetCodCli: input.respCodCli })
  }
  candidates.push({ raw: input.cliTel2, source: 'paciente', targetCodCli: input.codCli })
  candidates.push({ raw: input.cliTel, source: 'paciente', targetCodCli: input.codCli })

  for (const item of candidates) {
    const wa = normalizeBrazilWhatsApp(item.raw, item.targetCodCli)
    if (wa) {
      return {
        phoneWa: wa,
        phoneDisplay: formatPhoneDisplay(wa) || wa,
        source: item.source,
        targetCodCli: item.targetCodCli,
      }
    }
  }
  return null
}

function firstName(value?: string | null): string {
  const clean = String(value || '').trim()
  if (!clean) return ''
  const first = clean.split(/\s+/)[0] || ''
  return first.charAt(0).toUpperCase() + first.slice(1).toLocaleLowerCase('pt-BR')
}

export function renderWhatsAppInviteText(input: {
  responsibleName?: string | null
  patientName?: string | null
  dataHora: string | Date
  nurseName?: string | null
  confirmUrl: string
  template?: string | null
}): string {
  const date = input.dataHora instanceof Date ? input.dataHora : new Date(input.dataHora)
  const dayStr = date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const timeStr = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const greetingName = firstName(input.responsibleName) || firstName(input.patientName)
  const greeting = greetingName ? `Olá, ${greetingName}!` : 'Olá!'
  const patient = String(input.patientName || 'o paciente').trim()
  const nurse = String(input.nurseName || 'Equipe de enfermagem').trim()

  const customTemplate = String(input.template || '').trim()
  if (customTemplate) {
    return customTemplate
      .replace(/\{saudacao\}/gi, greeting)
      .replace(/\{paciente\}/gi, patient)
      .replace(/\{data\}/gi, dayStr)
      .replace(/\{hora\}/gi, timeStr)
      .replace(/\{enfermeira\}/gi, nurse)
      .replace(/\{link\}/gi, input.confirmUrl)
  }

  const lines = [
    greeting,
    `A equipe de enfermagem da *Cuida e Amor* agendou uma visita clínica para *${patient}*.`,
    `📅 *Data:* ${dayStr} às ${timeStr}`,
    input.nurseName ? `👩‍⚕️ *Enfermeira:* ${input.nurseName}` : '',
    '',
    'Por favor, confirme ou responda ao agendamento clicando no link abaixo:',
    input.confirmUrl,
  ].filter(line => line !== '')
  return lines.join('\n')
}

export function buildWhatsAppInviteUrl(input: {
  phoneWa: string
  responsibleName?: string | null
  patientName?: string | null
  dataHora: string | Date
  nurseName?: string | null
  confirmUrl: string
  template?: string | null
}): string {
  const text = renderWhatsAppInviteText(input)
  return `https://wa.me/${input.phoneWa}?text=${encodeURIComponent(text)}`
}
