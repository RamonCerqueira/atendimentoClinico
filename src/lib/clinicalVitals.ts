export type VitalTone = 'normal' | 'attention' | 'critical' | 'empty'

export type VitalAssessment = {
  tone: VitalTone
  badge: string
  numeric: number | null
}

export function parseNumericVital(value?: string | null): number | null {
  if (!value) return null
  const match = String(value).replace(',', '.').match(/[+-]?\d+(?:\.\d+)?/)
  if (!match) return null
  const n = Number(match[0])
  return Number.isFinite(n) ? n : null
}

export function parseBloodPressure(value?: string | null): { sys: number; dia: number | null } | null {
  if (!value) return null
  const cleaned = String(value).replace(',', '.').trim()
  const pair = cleaned.match(/(\d+(?:\.\d+)?)\s*[/xX-]\s*(\d+(?:\.\d+)?)/)
  if (pair) {
    const sys = Number(pair[1])
    const dia = Number(pair[2])
    if (Number.isFinite(sys)) return { sys, dia: Number.isFinite(dia) ? dia : null }
  }
  const single = parseNumericVital(cleaned)
  return single !== null ? { sys: single, dia: null } : null
}

export function assessBloodPressure(value?: string | null): VitalAssessment {
  const bp = parseBloodPressure(value)
  if (!bp) return { tone: 'empty', badge: '', numeric: null }
  const { sys, dia } = bp
  if (sys >= 160 || sys < 90 || (dia !== null && (dia >= 100 || dia < 55))) {
    return { tone: 'critical', badge: sys < 90 ? 'Hipotensão' : 'PA elevada', numeric: sys }
  }
  if (sys >= 140 || sys < 100 || (dia !== null && (dia >= 90 || dia < 60))) {
    return { tone: 'attention', badge: 'Atenção', numeric: sys }
  }
  return { tone: 'normal', badge: 'Estável', numeric: sys }
}

export function assessSpo2(value?: string | null): VitalAssessment {
  const n = parseNumericVital(value)
  if (n === null) return { tone: 'empty', badge: '', numeric: null }
  if (n < 92) return { tone: 'critical', badge: 'Dessaturação', numeric: n }
  if (n < 95) return { tone: 'attention', badge: 'Limítrofe', numeric: n }
  return { tone: 'normal', badge: 'Normal', numeric: n }
}

export function assessHeartRate(value?: string | null): VitalAssessment {
  const n = parseNumericVital(value)
  if (n === null) return { tone: 'empty', badge: '', numeric: null }
  if (n < 50 || n > 110) return { tone: 'critical', badge: n < 50 ? 'Bradicardia' : 'Taquicardia', numeric: n }
  if (n < 60 || n > 100) return { tone: 'attention', badge: 'Atenção', numeric: n }
  return { tone: 'normal', badge: 'Normal', numeric: n }
}

export function assessTemperature(value?: string | null): VitalAssessment {
  const n = parseNumericVital(value)
  if (n === null) return { tone: 'empty', badge: '', numeric: null }
  if (n >= 37.8 || n < 35.5) return { tone: 'critical', badge: n >= 37.8 ? 'Febre' : 'Hipotermia', numeric: n }
  if (n >= 37.3 || n < 36.0) return { tone: 'attention', badge: n >= 37.3 ? 'Subfebril' : 'Baixa', numeric: n }
  return { tone: 'normal', badge: 'Afebril', numeric: n }
}

export function assessRespiratoryRate(value?: string | null): VitalAssessment {
  const n = parseNumericVital(value)
  if (n === null) return { tone: 'empty', badge: '', numeric: null }
  if (n < 10 || n > 24) return { tone: 'critical', badge: n > 24 ? 'Taquipneia' : 'Bradipneia', numeric: n }
  if (n < 12 || n > 20) return { tone: 'attention', badge: 'Atenção', numeric: n }
  return { tone: 'normal', badge: 'Normal', numeric: n }
}

export function assessHgt(value?: string | null): VitalAssessment {
  const n = parseNumericVital(value)
  if (n === null) return { tone: 'empty', badge: '', numeric: null }
  if (n < 70 || n > 250) return { tone: 'critical', badge: n < 70 ? 'Hipoglicemia' : 'Hiperglicemia', numeric: n }
  if (n > 180) return { tone: 'attention', badge: 'Elevada', numeric: n }
  return { tone: 'normal', badge: 'Normal', numeric: n }
}

export type VitalFieldKey =
  | 'PressaoArterial'
  | 'Spo2'
  | 'FrequenciaCardiaca'
  | 'Temperatura'
  | 'FrequenciaRespiratoria'
  | 'Hgt'

export const CLINICAL_VITALS_META: Array<{
  key: VitalFieldKey
  label: string
  shortLabel: string
  unit: string
  assess: (val?: string | null) => VitalAssessment
}> = [
  { key: 'PressaoArterial', label: 'Pressão arterial', shortLabel: 'PA', unit: 'mmHg', assess: assessBloodPressure },
  { key: 'Spo2', label: 'Saturação (SpO₂)', shortLabel: 'SpO₂', unit: '%', assess: assessSpo2 },
  { key: 'FrequenciaCardiaca', label: 'Freq. cardíaca', shortLabel: 'FC', unit: 'bpm', assess: assessHeartRate },
  { key: 'Temperatura', label: 'Temperatura', shortLabel: 'Temp.', unit: '°C', assess: assessTemperature },
  { key: 'FrequenciaRespiratoria', label: 'Freq. respiratória', shortLabel: 'FR', unit: 'irpm', assess: assessRespiratoryRate },
  { key: 'Hgt', label: 'Glicemia (HGT)', shortLabel: 'HGT', unit: 'mg/dL', assess: assessHgt },
]

export function formatVitalDelta(current: number | null, previous: number | null, unit: string): string | null {
  if (current === null || previous === null) return null
  const diff = Number((current - previous).toFixed(1))
  if (diff === 0) return 'Sem variação'
  const sign = diff > 0 ? '+' : ''
  return `${sign}${diff} ${unit}`
}

export function parseStoredStringList(value?: string | null): string[] {
  if (!value) return []
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : [value]
  } catch {
    return value.trim() ? [value.trim()] : []
  }
}
