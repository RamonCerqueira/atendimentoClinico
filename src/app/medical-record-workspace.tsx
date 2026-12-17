'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity, AlertTriangle, ArrowLeft, ArrowLeftRight, CalendarDays, Camera, Check, ChevronLeft, ChevronRight,
  ClipboardCheck, ClipboardList, Clock3, Copy, FileText, HeartPulse, MapPin, Pencil, Pill, Plus, Printer,
  RefreshCw, Search, ShieldAlert, Star, Stethoscope, Trash2, TrendingUp, UserRound,
} from 'lucide-react'
import {
  CLINICAL_VITALS_META, formatVitalDelta, parseStoredStringList, type VitalFieldKey,
} from '@/lib/clinicalVitals'
import ClinicalAttachmentsPanel, { type ClinicalAttachment } from '@/components/clinical-attachments-panel'
import GeriatricScalesPanel, { type GeriatricScaleRow } from '@/components/geriatric-scales-panel'
import ClinicalMedicationsPanel, { type ClinicalMedication } from '@/components/clinical-medications-panel'
import EditEvolutionModal from '@/components/edit-evolution-modal'
import { parseCareRoutine } from './care-plan-workspace'

type RecordPatient = {
  id: number; responsavel_id?: number | null; nome: string; razao?: string | null
  data_nascimento?: string | null; sexo?: string | null; telefone?: string | null; celular?: string | null
  email?: string | null; endereco?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null
  segmento?: string | null; responsavel_nome?: string | null; responsavel_contato?: string | null
}
type RecordScale = {
  id: number; ativa: boolean; status: string; contratante?: string | null; responsavel?: string | null
  dataInicio?: string | null; dataFim?: string | null; cuidadores?: { id: number; nome: string }[]
}
type RecordAnamnesis = {
  AnamneseId: number; MotivoConsulta?: string | null; Patologias?: string | null; OutrosPatologias?: string | null
  HistoricoFamiliar?: string | null; AtividadeFisica?: string | null; Tabagismo?: string | null; Etilismo?: string | null
  FuncionamentoIntestinal?: string | null; Consistencia?: string | null; Observacoes?: string | null
  DataAlteracao?: string | null
  FichaAnamnese_Medicamento?: { MedicamentoId: number; Nome?: string | null; Dose?: string | null; Horarios?: string | null; Motivo?: string | null }[]
}
type RecordEvolution = {
  EvolucaoId: number; CodCli: number; EnfermeiraCodUsu?: number; VisitaId?: number | null; DataHora: string; Enfermeira?: string | null
  EnfermeiraNomeCompleto?: string | null; EnfermeiraCoren?: string | null; EnfermeiraCategoria?: string | null
  AtualizadoEm?: string | null; AtualizadoPor?: number | null; AtualizadoPorNome?: string | null
  PressaoArterial?: string | null; Spo2?: string | null; FrequenciaCardiaca?: string | null
  Temperatura?: string | null; FrequenciaRespiratoria?: string | null; Hgt?: string | null
  Consciencia?: string | null; CondicaoGeral?: string | null; Pele?: string | null; Observacoes?: string | null
  PossuiLpp?: string | null; LocalizacaoLpp?: string | null; GrauLpp?: string | null
  Curativos?: string | null; Lesoes?: string | null; Satisfacao?: string | null
  SatisfacaoMonitoramentoComunicacao?: number | null; SatisfacaoSuporteEnfermagem?: number | null
  SatisfacaoCuidadoresDia?: number | null; SatisfacaoCuidadoresNoite?: number | null
  SatisfacaoMonitoramentoSemana?: number | null; SatisfacaoMonitoramentoFimSemana?: number | null
  SatisfacaoEquipeManha?: number | null; SatisfacaoEquipeTarde?: number | null
}
type RecordCarePlan = {
  PlanoId: number; Objetivos?: string | null; Cuidados?: string | null; Riscos?: string | null
  Contatos?: string | null; RotinaChecklist?: string | null; RevisarEm?: string | null; CriadoEm: string; Enfermeira?: string | null; EnfermeiraCoren?: string | null
}
type RecordIncident = {
  IntercorrenciaId: number; Categoria: string; Gravidade: string; Relato: string
  Conduta?: string | null; Encaminhamento?: string | null; Comunicados?: string | null; Desfecho?: string | null; Status: string; DataHora: string; Enfermeira?: string | null
}
type RecordVisit = {
  VisitaId: number; DataHora: string; Status: string; StatusEfetivo: string; StatusLabel: string
  DuracaoMinutos?: number | null
  Enfermeira?: string | null; MotivoStatus?: string | null; EvolucaoId?: number | null
}

type ProntuarioPayload = {
  paciente: RecordPatient
  escala: RecordScale | null
  anamnese: RecordAnamnesis | null
  evolucoes: RecordEvolution[]
  planoAtual: RecordCarePlan | null
  planosVersoes: RecordCarePlan[]
  intercorrencias: RecordIncident[]
  visitas: RecordVisit[]
  anexos?: ClinicalAttachment[]
  escalasGeriatricas?: GeriatricScaleRow[]
  medicamentosClinicos?: ClinicalMedication[]
}

function calcAge(dateStr?: string | null): number | null {
  if (!dateStr) return null
  const born = new Date(`${dateStr.slice(0, 10)}T12:00:00`)
  if (Number.isNaN(born.getTime())) return null
  const now = new Date()
  let age = now.getFullYear() - born.getFullYear()
  if (now.getMonth() < born.getMonth() || (now.getMonth() === born.getMonth() && now.getDate() < born.getDate())) age--
  return age
}

function relativeTimeLabel(iso?: string | null): string {
  if (!iso) return 'Sem registros'
  const date = new Date(iso)
  const diffDays = Math.floor((Date.now() - date.getTime()) / (24 * 60 * 60 * 1000))
  if (diffDays <= 0) return `Hoje às ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
  if (diffDays === 1) return `Ontem às ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
  return `Há ${diffDays} dias (${date.toLocaleDateString('pt-BR')})`
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase()
}

function hasAnyAlert(ev: RecordEvolution): boolean {
  if (ev.PossuiLpp === 'Sim') return true
  return CLINICAL_VITALS_META.some(m => {
    const tone = m.assess(ev[m.key]).tone
    return tone === 'critical' || tone === 'attention'
  })
}

function RecordVitalTrend({ evolutions }: { evolutions: RecordEvolution[] }) {
  const [metricKey, setMetricKey] = useState<VitalFieldKey>('PressaoArterial')
  const metricsSummary = useMemo(() => {
    const recent = evolutions.slice(0, 12)
    return CLINICAL_VITALS_META.map(meta => {
      const vals = recent.flatMap(ev => {
        const n = meta.assess(ev[meta.key]).numeric
        return n === null ? [] : [n]
      })
      return { ...meta, count: vals.length, latest: vals.length ? vals[0] : null }
    })
  }, [evolutions])

  useEffect(() => {
    const current = metricsSummary.find(m => m.key === metricKey)
    if (current && current.count === 0) {
      const firstWithData = metricsSummary.find(m => m.count > 0)
      if (firstWithData) setMetricKey(firstWithData.key)
    }
  }, [metricsSummary, metricKey])

  const metric = CLINICAL_VITALS_META.find(m => m.key === metricKey) || CLINICAL_VITALS_META[0]!
  const points = useMemo(() => evolutions.slice(0, 12).reverse().flatMap(ev => {
    const n = metric.assess(ev[metric.key]).numeric
    return n === null ? [] : [{ date: ev.DataHora, value: n }]
  }), [evolutions, metric])

  const min = points.length ? Math.min(...points.map(p => p.value)) : 0
  const max = points.length ? Math.max(...points.map(p => p.value)) : 1
  const avg = points.length ? Number((points.reduce((sum, p) => sum + p.value, 0) / points.length).toFixed(1)) : null
  const latest = points.length ? points[points.length - 1]!.value : null
  const span = max - min || Math.max(1, Math.abs(max) * 0.12)
  const coords = points.map((pt, idx) => ({
    ...pt,
    x: points.length === 1 ? 360 : 42 + idx * (636 / (points.length - 1)),
    y: 24 + (1 - (pt.value - (min - span * 0.12)) / (span * 1.24)) * 132,
  }))
  const path = coords.map((pt, idx) => `${idx ? 'L' : 'M'}${pt.x},${pt.y}`).join(' ')
  const areaPath = coords.length > 1 ? `${path} L${coords[coords.length - 1]!.x},162 L${coords[0]!.x},162 Z` : ''
  const gridLabels = [max, min + span / 2, min].map(v => Number(v.toFixed(1)))

  return (
    <section className="panel vital-trend-panel record-trend-panel" aria-labelledby="record-vital-trend-title">
      <div className="panel-heading">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp size={18} className="text-[var(--brand)]" />
            <h2 id="record-vital-trend-title">Curva evolutiva dos sinais vitais</h2>
          </div>
          <p>Acompanhamento das últimas 12 evoluções registradas para comparação longitudinal.</p>
        </div>
        <span className="history-count">{points.length} {points.length === 1 ? 'leitura' : 'leituras'}</span>
      </div>
      <div className="vital-trend-tabs" role="tablist" aria-label="Selecionar sinal vital">
        {metricsSummary.map(item => (
          <button key={item.key} type="button" role="tab" aria-selected={metricKey === item.key} className={metricKey === item.key ? 'active' : ''} onClick={() => setMetricKey(item.key)}>
            <span className="vital-tab-label">{item.label}</span>
            <span className="vital-tab-value">{item.count > 0 && item.latest !== null ? `${item.latest} ${item.unit}` : '—'}</span>
          </button>
        ))}
      </div>
      {points.length ? (
        <>
          <div className="vital-trend-kpis">
            <div><small>Última leitura</small><strong>{latest} <span>{metric.unit}</span></strong></div>
            <div><small>Média ({points.length})</small><strong>{avg} <span>{metric.unit}</span></strong></div>
            <div><small>Mín / Máx</small><strong>{min} – {max} <span>{metric.unit}</span></strong></div>
          </div>
          <div className="vital-trend-chart">
            <svg viewBox="0 0 720 198" role="img" aria-label={`${metric.label}: ${points.length} leituras`}>
              <defs>
                <linearGradient id="recordVitalGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--brand)" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="var(--brand)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[30, 96, 162].map(y => <line key={y} x1="42" y1={y} x2="678" y2={y} className="vital-trend-grid" />)}
              {gridLabels.map((lbl, i) => <text key={i} x="4" y={34 + i * 66} className="vital-trend-label">{lbl}</text>)}
              {areaPath && <path d={areaPath} fill="url(#recordVitalGrad)" />}
              {coords.length > 1 && <path d={path} className="vital-trend-line" />}
              {coords.map((pt, i) => (
                <g key={`${pt.date}-${i}`}>
                  <circle cx={pt.x} cy={pt.y} r="5" className="vital-trend-dot">
                    <title>{`${new Date(pt.date).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}: ${pt.value} ${metric.unit}`}</title>
                  </circle>
                  {(i === 0 || i === coords.length - 1 || i % 3 === 0) && (
                    <text x={pt.x} y="190" textAnchor="middle" className="vital-trend-date">
                      {new Date(pt.date).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}
                    </text>
                  )}
                </g>
              ))}
            </svg>
          </div>
        </>
      ) : (
        <div className="vital-trend-empty">
          <div className="empty-icon"><HeartPulse size={20} /></div>
          <strong>Sem leituras de {metric.label.toLowerCase()}</strong>
          <span>As medições salvas nas evoluções aparecerão automaticamente aqui.</span>
        </div>
      )}
    </section>
  )
}

export default function MedicalRecordWorkspace({
  patientId,
  initialEvolutionId,
  canDelete = false,
  currentUserId,
  isAdmin = false,
  printFooter,
  onBack,
  onNewEvolution,
}: {
  patientId: number
  initialEvolutionId?: number | null
  canDelete?: boolean
  currentUserId?: number
  isAdmin?: boolean
  printFooter?: string
  onBack: () => void
  onNewEvolution: (patientId: number) => void
}) {
  const [data, setData] = useState<ProntuarioPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [tab, setTab] = useState<'evolucoes' | 'contexto' | 'escalas' | 'anexos' | 'ocorrencias'>('evolucoes')
  const [consolidatedPrint, setConsolidatedPrint] = useState(false)
  const [selectedEvoId, setSelectedEvoId] = useState<number | null>(initialEvolutionId ?? null)
  const [editingEvo, setEditingEvo] = useState<RecordEvolution | null>(null)
  const [evoSearch, setEvoSearch] = useState('')
  const [compareMode, setCompareMode] = useState(false)
  const [compareA, setCompareA] = useState<number | null>(null)
  const [compareB, setCompareB] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/atendimento-clinico/pacientes/${patientId}/prontuario`, { cache: 'no-store' })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok || !payload.sucesso) {
        throw new Error(payload.mensagem || 'Não foi possível carregar o prontuário.')
      }
      setData(payload)
      const list: RecordEvolution[] = payload.evolucoes || []
      setSelectedEvoId(prev => {
        if (initialEvolutionId && list.some(e => e.EvolucaoId === initialEvolutionId)) return initialEvolutionId
        if (prev && list.some(e => e.EvolucaoId === prev)) return prev
        return list[0]?.EvolucaoId ?? null
      })
      if (list.length >= 2) {
        setCompareA(list[0]!.EvolucaoId)
        setCompareB(list[1]!.EvolucaoId)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível carregar o prontuário.')
    } finally {
      setLoading(false)
    }
  }, [patientId, initialEvolutionId])

  useEffect(() => { void load() }, [load])

  const evolutions = data?.evolucoes || []
  const filteredEvolutions = useMemo(() => {
    const q = evoSearch.trim().toLocaleLowerCase('pt-BR')
    if (!q) return evolutions
    return evolutions.filter(ev => {
      const dt = new Date(ev.DataHora).toLocaleString('pt-BR')
      return `${dt} ${ev.Enfermeira || ''} ${ev.Observacoes || ''} ${ev.Consciencia || ''} ${ev.CondicaoGeral || ''}`.toLocaleLowerCase('pt-BR').includes(q)
    })
  }, [evolutions, evoSearch])

  const selectedIndex = evolutions.findIndex(e => e.EvolucaoId === selectedEvoId)
  const activeEvo = selectedIndex >= 0 ? evolutions[selectedIndex]! : evolutions[0] || null
  const previousEvo = selectedIndex >= 0 && selectedIndex + 1 < evolutions.length
    ? evolutions[selectedIndex + 1]!
    : (selectedIndex < 0 && evolutions.length > 1 ? evolutions[1]! : null)

  const evoA = evolutions.find(e => e.EvolucaoId === compareA) || evolutions[0] || null
  const evoB = evolutions.find(e => e.EvolucaoId === compareB) || evolutions[1] || null

  // Triagem clínica automática (baseada na última evolução + intercorrências abertas + revisão de plano)
  const clinicalAlerts = useMemo(() => {
    const alerts: Array<{ id: string; tone: 'critical' | 'attention'; text: string }> = []
    const latest = evolutions[0]
    if (latest) {
      for (const meta of CLINICAL_VITALS_META) {
        const assessment = meta.assess(latest[meta.key])
        if (assessment.tone === 'critical' || assessment.tone === 'attention') {
          alerts.push({
            id: `vital-${meta.key}`,
            tone: assessment.tone,
            text: `${meta.shortLabel} ${latest[meta.key]} ${meta.unit} (${assessment.badge})`,
          })
        }
      }
      if (latest.PossuiLpp === 'Sim') {
        alerts.push({
          id: 'lpp',
          tone: 'critical',
          text: `LPP ativa${latest.LocalizacaoLpp ? `: ${latest.LocalizacaoLpp}` : ''}${latest.GrauLpp ? ` (${latest.GrauLpp})` : ''}`,
        })
      }
    }
    const openIncidents = (data?.intercorrencias || []).filter(i => i.Status !== 'RESOLVIDA')
    if (openIncidents.length) {
      alerts.push({
        id: 'incidents',
        tone: openIncidents.some(i => ['CRITICA', 'ALTA'].includes(i.Gravidade)) ? 'critical' : 'attention',
        text: `${openIncidents.length} ${openIncidents.length === 1 ? 'intercorrência em aberto' : 'intercorrências em aberto'}`,
      })
    }
    if (data?.planoAtual?.RevisarEm) {
      const reviewDate = new Date(`${String(data.planoAtual.RevisarEm).slice(0, 10)}T12:00:00`)
      if (reviewDate.getTime() < new Date(new Date().toDateString()).getTime()) {
        alerts.push({ id: 'plan-overdue', tone: 'attention', text: 'Revisão do plano de cuidado vencida' })
      }
    }
    return alerts
  }, [evolutions, data])

  async function handleCopyClinicalSummary() {
    if (!data?.paciente) return
    const p = data.paciente
    const age = calcAge(p.data_nascimento)
    const ev = activeEvo
    const lines = [
      `*PRONTUÁRIO CLÍNICO · CUIDA E AMOR*`,
      `Paciente: *${p.nome}* (#${p.id}${age !== null ? ` · ${age} anos` : ''})`,
      ev ? `Evolução de ${new Date(ev.DataHora).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · Enf. ${ev.Enfermeira || 'Equipe clínica'}` : 'Sem evoluções registradas.',
    ]
    if (ev) {
      const vitals = CLINICAL_VITALS_META
        .filter(m => ev[m.key])
        .map(m => `${m.shortLabel}: ${ev[m.key]} ${m.unit}`)
      if (vitals.length) lines.push(`🩺 Sinais vitais: ${vitals.join(' | ')}`)
      const assessment = [ev.Consciencia, ev.CondicaoGeral && `Condição geral: ${ev.CondicaoGeral}`].filter(Boolean)
      if (assessment.length) lines.push(`📋 Avaliação: ${assessment.join(' · ')}`)
      const skin = parseStoredStringList(ev.Pele)
      const dressings = parseStoredStringList(ev.Curativos)
      if (skin.length) lines.push(`Pele: ${skin.join(', ')}`)
      if (ev.PossuiLpp === 'Sim') lines.push(`⚠️ LPP: ${ev.LocalizacaoLpp || 'Presente'}${ev.GrauLpp ? ` (${ev.GrauLpp})` : ''}`)
      if (dressings.length) lines.push(`🩹 Curativos: ${dressings.join(', ')}`)
      if (ev.Lesoes) lines.push(`Lesões: ${ev.Lesoes}`)
      if (ev.Observacoes) lines.push(`📝 Observações:\n${ev.Observacoes}`)
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopied(true)
      setNotice('Resumo clínico copiado para a área de transferência.')
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      setError('Não foi possível copiar o resumo automaticamente.')
    }
  }

  async function handleDeleteEvolution(evolucaoId: number) {
    const motivo = window.prompt('Motivo da exclusão desta evolução clínica (opcional — o registro ficará preservado na auditoria):', '')
    if (motivo === null) return
    setError(''); setNotice('')
    try {
      const response = await fetch(`/api/atendimento-clinico/pacientes/${patientId}/evolucoes/${evolucaoId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivo: motivo.trim() || undefined }),
      })
      const res = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(res.mensagem || 'Não foi possível excluir a evolução.')
      setNotice('Evolução clínica arquivada na auditoria.')
      await load()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível excluir a evolução.')
    }
  }

  if (loading) {
    return (
      <section className="medical-record-workspace">
        <div className="panel p-8 flex items-center justify-center gap-3">
          <span className="spinner" />Carregando prontuário clínico 360°…
        </div>
      </section>
    )
  }

  if (error && !data) {
    return (
      <section className="medical-record-workspace">
        <div className="panel empty-state" role="alert">
          <div className="empty-icon"><AlertTriangle size={22} /></div>
          <strong>Não foi possível abrir o prontuário</strong>
          <span>{error}</span>
          <div className="flex gap-2 mt-2">
            <button type="button" className="secondary small" onClick={onBack}><ArrowLeft size={14} />Voltar</button>
            <button type="button" className="primary small" onClick={() => void load()}><RefreshCw size={14} />Tentar novamente</button>
          </div>
        </div>
      </section>
    )
  }

  if (!data) return null
  const { paciente, escala, anamnese, planoAtual, planosVersoes, intercorrencias, visitas } = data
  const anexos = data.anexos || []
  const escalasGeriatricas = data.escalasGeriatricas || []
  const medicamentosClinicos = data.medicamentosClinicos || []
  const careRoutine = parseCareRoutine(planoAtual?.RotinaChecklist)
  const age = calcAge(paciente.data_nascimento)
  const completedVisits = visitas.filter(v => v.Status === 'REALIZADA').length
  const plannedVisits = visitas.filter(v => v.Status !== 'CANCELADA').length
  const adherenceRate = plannedVisits ? Math.round((completedVisits * 100) / plannedVisits) : null
  const openIncidentsCount = intercorrencias.filter(i => i.Status !== 'RESOLVIDA').length

  function triggerConsolidatedPrint() {
    setConsolidatedPrint(true)
    window.setTimeout(() => {
      window.print()
      window.setTimeout(() => setConsolidatedPrint(false), 600)
    }, 120)
  }

  return (
    <section className={`medical-record-workspace ${consolidatedPrint ? 'is-consolidated-print' : ''}`}>
      {/* Cabeçalho oficial para impressão / PDF */}
      <header className="record-print-header">
        <img src="/logo01.svg" alt="Cuida e Amor" />
        <div>
          <strong>PRONTUÁRIO CLÍNICO DOMICILIAR · CUIDA E AMOR</strong>
          <span>{paciente.nome} · Prontuário #{paciente.id}{age !== null ? ` · ${age} anos` : ''}{paciente.sexo ? ` · ${paciente.sexo}` : ''}</span>
          <small>Emitido em {new Date().toLocaleString('pt-BR')} · Total de {evolutions.length} evoluções registradas</small>
        </div>
      </header>

      {/* Barra superior de retorno e ações */}
      <div className="record-topbar-actions no-print">
        <button type="button" className="secondary small" onClick={onBack}>
          <ArrowLeft size={15} />Voltar
        </button>
        <div className="record-topbar-right">
          {evolutions.length >= 2 && (
            <button
              type="button"
              className={compareMode ? 'primary small' : 'btn-pastel-reschedule small'}
              onClick={() => { setTab('evolucoes'); setCompareMode(prev => !prev) }}
            >
              <ArrowLeftRight size={14} />{compareMode ? 'Sair da comparação' : 'Comparar datas'}
            </button>
          )}
          <button type="button" className="btn-pastel-confirm small" onClick={() => void handleCopyClinicalSummary()} disabled={!activeEvo}>
            {copied ? <Check size={14} /> : <Copy size={14} />}{copied ? 'Resumo copiado' : 'Copiar resumo'}
          </button>
          <button type="button" className="secondary small" onClick={() => window.print()}>
            <Printer size={14} />Imprimir folha
          </button>
          <button type="button" className="btn-pastel-confirm small" onClick={triggerConsolidatedPrint}>
            <FileText size={14} />PDF Consolidado
          </button>
          <button type="button" className="primary small" onClick={() => onNewEvolution(paciente.id)}>
            <Plus size={15} />Nova evolução
          </button>
        </div>
      </div>

      {(error || notice) && (
        <div role={error ? 'alert' : 'status'} className={`toast no-print ${error ? 'toast-error' : ''}`} style={{ position: 'static', width: '100%' }}>
          {error ? <AlertTriangle size={16} /> : <Check size={16} />}
          <span className="flex-1">{error || notice}</span>
        </div>
      )}

      {/* Cabeçalho Clínico do Paciente */}
      <section className="panel record-hero">
        <div className="record-hero-main">
          <div className="avatar record-hero-avatar">{initials(paciente.nome)}</div>
          <div className="record-hero-copy">
            <div className="record-hero-eyebrow-row">
              <span className="eyebrow">PRONTUÁRIO CLÍNICO · #{paciente.id}</span>
              <span className={`scale-status ${escala?.ativa ? 'active' : 'inactive'}`}>
                <i />{escala?.ativa ? `Escala #${escala.id} ativa` : escala ? `Última escala #${escala.id} (${escala.status})` : 'Sem escala ativa'}
              </span>
            </div>
            <h1>{paciente.nome}</h1>
            <div className="record-hero-meta">
              {age !== null && <span>{age} anos</span>}
              {paciente.sexo && <span>{paciente.sexo}</span>}
              {paciente.bairro && <span><MapPin size={13} />{paciente.bairro}{paciente.cidade ? `, ${paciente.cidade}` : ''}</span>}
              {paciente.responsavel_nome && <span><UserRound size={13} />Resp.: {paciente.responsavel_nome}{paciente.responsavel_contato && !/n[aã]o\s*preenchido/i.test(paciente.responsavel_contato) ? ` · ${paciente.responsavel_contato}` : ''}</span>}
            </div>
          </div>
          <div className="record-hero-stats">
            <div>
              <small>EVOLUÇÕES</small>
              <strong>{evolutions.length}</strong>
            </div>
            <div>
              <small>ÚLTIMA EVOLUÇÃO</small>
              <strong>{relativeTimeLabel(evolutions[0]?.DataHora)}</strong>
            </div>
          </div>
        </div>

        {/* Faixa permanente de Alergias / Patologias / Riscos */}
        {(anamnese?.Patologias || anamnese?.OutrosPatologias || planoAtual?.Riscos) && (
          <div className="patient-critical-strip" role="note" aria-label="Patologias, alergias e riscos críticos">
            <AlertTriangle size={15} />
            <div>
              {(anamnese?.Patologias || anamnese?.OutrosPatologias) && (
                <span><strong>Patologias / Alergias:</strong> {[anamnese?.Patologias, anamnese?.OutrosPatologias].filter(Boolean).join(' · ')}</span>
              )}
              {planoAtual?.Riscos && (
                <span><strong>Riscos / Alertas:</strong> {planoAtual.Riscos}</span>
              )}
            </div>
          </div>
        )}

        {/* Faixa de Alertas Clínicos Automáticos */}
        {clinicalAlerts.length > 0 && (
          <div className="record-alert-strip" role="status" aria-label="Sinais de atenção clínica">
            <span className="record-alert-label"><AlertTriangle size={14} />Atenção clínica:</span>
            <div className="record-alert-pills">
              {clinicalAlerts.map(al => (
                <span key={al.id} className={`record-alert-pill tone-${al.tone}`}>{al.text}</span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Navegação interna do Prontuário 360° */}
      <nav className="report-subnav no-print" aria-label="Seções do prontuário">
        <button type="button" className={tab === 'evolucoes' ? 'active' : ''} onClick={() => setTab('evolucoes')}>
          <Stethoscope size={16} />Evoluções ({evolutions.length})
        </button>
        <button type="button" className={tab === 'contexto' ? 'active' : ''} onClick={() => setTab('contexto')}>
          <ClipboardList size={16} />Anamnese, Meds & Plano
        </button>
        <button type="button" className={tab === 'escalas' ? 'active' : ''} onClick={() => setTab('escalas')}>
          <ClipboardCheck size={16} />Escalas ({escalasGeriatricas.length})
        </button>
        <button type="button" className={tab === 'anexos' ? 'active' : ''} onClick={() => setTab('anexos')}>
          <Camera size={16} />Fotos & Anexos ({anexos.length})
        </button>
        <button type="button" className={tab === 'ocorrencias' ? 'active' : ''} onClick={() => setTab('ocorrencias')}>
          <ShieldAlert size={16} />Intercorr. & Visitas ({openIncidentsCount > 0 ? `${openIncidentsCount} · ` : ''}{visitas.length})
        </button>
      </nav>

      {/* ABA 1: EVOLUÇÕES & SINAIS */}
      {tab === 'evolucoes' && (
        <>
          {!evolutions.length ? (
            <section className="panel empty-state">
              <div className="empty-icon"><FileText size={24} /></div>
              <strong>Nenhuma evolução clínica registrada ainda</strong>
              <span>Clique em “Nova evolução” acima para registrar o primeiro atendimento deste paciente.</span>
            </section>
          ) : compareMode && evolutions.length >= 2 && evoA && evoB ? (
            <section className="panel record-compare-panel">
              <div className="panel-heading">
                <div>
                  <h2>Comparativo clínico lado a lado</h2>
                  <p>Compare sinais vitais, condição clínica e observações entre duas datas para avaliar a evolução do paciente.</p>
                </div>
                <button type="button" className="secondary small" onClick={() => setCompareMode(false)}>Voltar à folha individual</button>
              </div>
              <div className="record-compare-selectors">
                <label className="input-field">
                  <span>Evolução A (Referência)</span>
                  <select value={evoA.EvolucaoId} onChange={e => setCompareA(Number(e.target.value))}>
                    {evolutions.map(ev => (
                      <option key={ev.EvolucaoId} value={ev.EvolucaoId}>
                        {new Date(ev.DataHora).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · {ev.Enfermeira || 'Equipe clínica'}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="input-field">
                  <span>Evolução B (Comparada)</span>
                  <select value={evoB.EvolucaoId} onChange={e => setCompareB(Number(e.target.value))}>
                    {evolutions.map(ev => (
                      <option key={ev.EvolucaoId} value={ev.EvolucaoId}>
                        {new Date(ev.DataHora).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · {ev.Enfermeira || 'Equipe clínica'}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="report-table-scroll">
                <table className="report-table record-compare-table">
                  <thead>
                    <tr>
                      <th>Parâmetro clínico</th>
                      <th>Evolução A · {new Date(evoA.DataHora).toLocaleDateString('pt-BR')}</th>
                      <th>Evolução B · {new Date(evoB.DataHora).toLocaleDateString('pt-BR')}</th>
                      <th>Variação (A vs B)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CLINICAL_VITALS_META.map(meta => {
                      const a = meta.assess(evoA[meta.key])
                      const b = meta.assess(evoB[meta.key])
                      const delta = formatVitalDelta(a.numeric, b.numeric, meta.unit)
                      return (
                        <tr key={meta.key}>
                          <td><strong>{meta.label}</strong></td>
                          <td><span className={`record-inline-tone tone-${a.tone}`}>{evoA[meta.key] ? `${evoA[meta.key]} ${meta.unit}` : '—'}</span></td>
                          <td><span className={`record-inline-tone tone-${b.tone}`}>{evoB[meta.key] ? `${evoB[meta.key]} ${meta.unit}` : '—'}</span></td>
                          <td><strong>{delta || '—'}</strong></td>
                        </tr>
                      )
                    })}
                    <tr>
                      <td><strong>Consciência</strong></td>
                      <td>{evoA.Consciencia || '—'}</td>
                      <td>{evoB.Consciencia || '—'}</td>
                      <td>{evoA.Consciencia && evoB.Consciencia && evoA.Consciencia !== evoB.Consciencia ? 'Alterada' : 'Mantida'}</td>
                    </tr>
                    <tr>
                      <td><strong>Condição geral</strong></td>
                      <td>{evoA.CondicaoGeral || '—'}</td>
                      <td>{evoB.CondicaoGeral || '—'}</td>
                      <td>{evoA.CondicaoGeral && evoB.CondicaoGeral && evoA.CondicaoGeral !== evoB.CondicaoGeral ? 'Alterada' : 'Mantida'}</td>
                    </tr>
                    <tr>
                      <td><strong>LPP / Lesões</strong></td>
                      <td>{evoA.PossuiLpp === 'Sim' ? `LPP: ${evoA.LocalizacaoLpp || 'Sim'} ${evoA.GrauLpp || ''}` : 'Sem LPP'}{evoA.Lesoes ? ` · ${evoA.Lesoes}` : ''}</td>
                      <td>{evoB.PossuiLpp === 'Sim' ? `LPP: ${evoB.LocalizacaoLpp || 'Sim'} ${evoB.GrauLpp || ''}` : 'Sem LPP'}{evoB.Lesoes ? ` · ${evoB.Lesoes}` : ''}</td>
                      <td>—</td>
                    </tr>
                    <tr>
                      <td><strong>Observações</strong></td>
                      <td className="record-compare-obs">{evoA.Observacoes || '—'}</td>
                      <td className="record-compare-obs">{evoB.Observacoes || '—'}</td>
                      <td>—</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            <div className="record-master-detail">
              {/* Índice cronológico (esquerda) */}
              <aside className="panel record-timeline-sidebar no-print" aria-label="Prontuários anteriores">
                <div className="record-sidebar-head">
                  <strong>Linha do tempo</strong>
                  <span>{evolutions.length} {evolutions.length === 1 ? 'registro' : 'registros'}</span>
                </div>
                {evolutions.length > 3 && (
                  <div className="record-sidebar-search">
                    <Search size={14} />
                    <input
                      value={evoSearch}
                      onChange={e => setEvoSearch(e.target.value)}
                      placeholder="Filtrar por data, enfermeira ou texto"
                      aria-label="Filtrar evoluções"
                    />
                  </div>
                )}
                <div className="record-timeline-list">
                  {filteredEvolutions.map(ev => {
                    const isLatest = ev.EvolucaoId === evolutions[0]?.EvolucaoId
                    const isSelected = ev.EvolucaoId === activeEvo?.EvolucaoId
                    const alerted = hasAnyAlert(ev)
                    const dt = new Date(ev.DataHora)
                    return (
                      <button
                        key={ev.EvolucaoId}
                        type="button"
                        className={`record-timeline-item ${isSelected ? 'active' : ''}`}
                        onClick={() => setSelectedEvoId(ev.EvolucaoId)}
                      >
                        <div className="record-timeline-top">
                          <strong>{dt.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}</strong>
                          <div className="flex items-center gap-1.5">
                            {alerted && <span className="record-mini-alert-dot" title="Possui sinal vital em atenção ou LPP" />}
                            {isLatest && <span className="record-latest-chip">Última</span>}
                          </div>
                        </div>
                        <small>{dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · {ev.Enfermeira || 'Equipe clínica'}</small>
                        <p className="record-timeline-preview">
                          {[ev.PressaoArterial && `PA ${ev.PressaoArterial}`, ev.Spo2 && `SpO₂ ${ev.Spo2}%`, ev.Temperatura && `${ev.Temperatura}°C`].filter(Boolean).join(' · ') || (ev.Observacoes ? ev.Observacoes.slice(0, 52) : 'Sem sinais vitais')}
                        </p>
                      </button>
                    )
                  })}
                </div>
              </aside>

              {/* Folha clínica da evolução selecionada (direita) */}
              {activeEvo && (
                <article className="panel record-sheet">
                  <header className="record-sheet-header">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="eyebrow">
                          {activeEvo.EvolucaoId === evolutions[0]?.EvolucaoId ? 'ÚLTIMA EVOLUÇÃO REGISTRADA' : `EVOLUÇÃO #${activeEvo.EvolucaoId}`}
                        </span>
                        {activeEvo.VisitaId && <span className="pending-badge tone-teal">Visita #{activeEvo.VisitaId}</span>}
                      </div>
                      <h2>{new Date(activeEvo.DataHora).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h2>
                      <p>
                        <Clock3 size={13} />{new Date(activeEvo.DataHora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · Profissional: <strong>{activeEvo.Enfermeira || 'Equipe clínica'}</strong>
                        {activeEvo.AtualizadoEm && (
                          <span style={{ marginLeft: 8, opacity: 0.8 }}>
                            · Editado em {new Date(activeEvo.AtualizadoEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            {activeEvo.AtualizadoPorNome ? ` por ${activeEvo.AtualizadoPorNome}` : ''}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="record-sheet-nav no-print">
                      {evolutions.length > 1 && (
                        <>
                          <button
                            type="button"
                            className="icon-button"
                            disabled={selectedIndex <= 0}
                            onClick={() => selectedIndex > 0 && setSelectedEvoId(evolutions[selectedIndex - 1]!.EvolucaoId)}
                            title="Evolução mais recente"
                            aria-label="Evolução mais recente"
                          >
                            <ChevronLeft size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            disabled={selectedIndex < 0 || selectedIndex >= evolutions.length - 1}
                            onClick={() => selectedIndex >= 0 && selectedIndex + 1 < evolutions.length && setSelectedEvoId(evolutions[selectedIndex + 1]!.EvolucaoId)}
                            title="Evolução anterior"
                            aria-label="Evolução anterior"
                          >
                            <ChevronRight size={16} />
                          </button>
                        </>
                      )}
                      {(isAdmin || (currentUserId != null && Number(activeEvo.EnfermeiraCodUsu) === currentUserId)) && (
                        <button type="button" className="secondary small" onClick={() => setEditingEvo(activeEvo)} title="Editar esta evolução concluída (registrado em auditoria)">
                          <Pencil size={14} />Editar
                        </button>
                      )}
                      {canDelete && (
                        <button type="button" className="danger-ghost-btn" onClick={() => void handleDeleteEvolution(activeEvo.EvolucaoId)} title="Excluir esta evolução">
                          <Trash2 size={14} />Excluir
                        </button>
                      )}
                    </div>
                  </header>

                  {/* Sinais Vitais com classificação clínica + delta vs anterior */}
                  <section className="record-section">
                    <h3 className="record-section-title"><HeartPulse size={15} />Sinais vitais</h3>
                    <div className="record-vital-grid">
                      {CLINICAL_VITALS_META.map(meta => {
                        const rawVal = activeEvo[meta.key]
                        const assessment = meta.assess(rawVal)
                        const prevAssessment = previousEvo ? meta.assess(previousEvo[meta.key]) : null
                        const delta = prevAssessment ? formatVitalDelta(assessment.numeric, prevAssessment.numeric, meta.unit) : null
                        return (
                          <div key={meta.key} className={`record-vital-card tone-${assessment.tone}`}>
                            <div className="record-vital-top">
                              <small>{meta.label}</small>
                              {assessment.badge && <span className={`record-vital-badge tone-${assessment.tone}`}>{assessment.badge}</span>}
                            </div>
                            <strong>
                              {rawVal ? rawVal : '—'}
                              {rawVal && <span> {meta.unit}</span>}
                            </strong>
                            {previousEvo && previousEvo[meta.key] && (
                              <span className="record-vital-delta">
                                Ant.: {previousEvo[meta.key]}{delta ? ` (${delta})` : ''}
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </section>

                  {/* Avaliação Clínica & Pele/Curativos */}
                  <section className="record-section">
                    <h3 className="record-section-title"><ClipboardCheck size={15} />Avaliação clínica, pele e cuidados</h3>
                    <div className="record-eval-grid">
                      <div>
                        <small>NÍVEL DE CONSCIÊNCIA</small>
                        <strong>{activeEvo.Consciencia || 'Não informado'}</strong>
                      </div>
                      <div>
                        <small>CONDIÇÃO GERAL</small>
                        <strong>{activeEvo.CondicaoGeral || 'Não informado'}</strong>
                      </div>
                      <div>
                        <small>LESÃO POR PRESSÃO (LPP)</small>
                        <strong className={activeEvo.PossuiLpp === 'Sim' ? 'text-danger-strong' : ''}>
                          {activeEvo.PossuiLpp === 'Sim'
                            ? `Sim${activeEvo.LocalizacaoLpp ? ` · ${activeEvo.LocalizacaoLpp}` : ''}${activeEvo.GrauLpp ? ` (${activeEvo.GrauLpp})` : ''}`
                            : activeEvo.PossuiLpp || 'Não'}
                        </strong>
                      </div>
                      <div>
                        <small>PELE</small>
                        <div className="record-tag-list">
                          {parseStoredStringList(activeEvo.Pele).length
                            ? parseStoredStringList(activeEvo.Pele).map((t, i) => <span key={i}>{t}</span>)
                            : <strong>Não informado</strong>}
                        </div>
                      </div>
                      <div>
                        <small>CURATIVOS</small>
                        <div className="record-tag-list">
                          {parseStoredStringList(activeEvo.Curativos).length
                            ? parseStoredStringList(activeEvo.Curativos).map((t, i) => <span key={i}>{t}</span>)
                            : <strong>Nenhum registrado</strong>}
                        </div>
                      </div>
                      <div>
                        <small>LESÕES / OUTROS ACHADOS</small>
                        <strong>{activeEvo.Lesoes || 'Nenhuma registrada'}</strong>
                      </div>
                    </div>
                  </section>

                  {/* Observações clínicas completas */}
                  <section className="record-section">
                    <h3 className="record-section-title"><FileText size={15} />Observações clínicas</h3>
                    <div className="record-obs-box">
                      {activeEvo.Observacoes || 'Sem observações registradas neste atendimento.'}
                    </div>
                  </section>

                  {/* Satisfação registrada na visita */}
                  {(() => {
                    const ratings = ([
                      ['Monitoramento & Comunicação', activeEvo.SatisfacaoMonitoramentoComunicacao],
                      ['Suporte da Enfermagem', activeEvo.SatisfacaoSuporteEnfermagem],
                      ['Cuidadores · dia', activeEvo.SatisfacaoCuidadoresDia],
                      ['Cuidadores · noite', activeEvo.SatisfacaoCuidadoresNoite],
                    ] as const).filter(([, v]) => Number(v) > 0)
                    if (!ratings.length && !activeEvo.Satisfacao) return null
                    return (
                      <section className="record-section">
                        <h3 className="record-section-title"><Star size={15} />Retorno do contratante / família</h3>
                        {ratings.length > 0 && (
                          <div className="history-ratings">
                            {ratings.map(([lbl, score]) => (
                              <span key={lbl}>{lbl}: <Star size={12} fill="currentColor" /> {score}/5</span>
                            ))}
                          </div>
                        )}
                        {activeEvo.Satisfacao && <p className="record-obs-box mt-2">{activeEvo.Satisfacao}</p>}
                      </section>
                    )
                  })()}

                  <footer className="record-print-signature">
                    <div>
                      <span>
                        Responsável pelo registro:{' '}
                        <strong>{activeEvo.EnfermeiraNomeCompleto || activeEvo.Enfermeira || 'Equipe de enfermagem Cuida e Amor'}</strong>
                        {activeEvo.EnfermeiraCoren ? ` · ${activeEvo.EnfermeiraCoren}` : ''}
                        {activeEvo.EnfermeiraCategoria ? ` (${activeEvo.EnfermeiraCategoria})` : ''}
                      </span>
                      <small>Registro imutável #{activeEvo.EvolucaoId} · {new Date(activeEvo.DataHora).toLocaleString('pt-BR')}{printFooter ? ` · ${printFooter}` : ''}</small>
                    </div>
                  </footer>
                </article>
              )}
            </div>
          )}

          {evolutions.length > 0 && <RecordVitalTrend evolutions={evolutions} />}
        </>
      )}

      {/* ABA 2: ANAMNESE, MEDICAMENTOS & PLANO DE CUIDADO */}
      {tab === 'contexto' && (
        <div className="record-context-grid">
          <section className="panel record-sheet">
            <div className="panel-heading">
              <div>
                <h2>Anamnese & Contexto de Saúde</h2>
                <p>Informações clínicas base do cadastro do paciente.</p>
              </div>
            </div>
            {anamnese ? (
              <div className="record-section">
                <div className="record-eval-grid">
                  <div><small>MOTIVO DO CUIDADO</small><strong>{anamnese.MotivoConsulta || 'Não informado'}</strong></div>
                  <div><small>PATOLOGIAS / ALERGIAS</small><strong>{[anamnese.Patologias, anamnese.OutrosPatologias].filter(Boolean).join(' · ') || 'Não informado'}</strong></div>
                  <div><small>HISTÓRICO FAMILIAR</small><strong>{anamnese.HistoricoFamiliar || 'Não informado'}</strong></div>
                  <div><small>FUNCIONAMENTO INTESTINAL</small><strong>{[anamnese.FuncionamentoIntestinal, anamnese.Consistencia].filter(Boolean).join(' · ') || 'Não informado'}</strong></div>
                </div>
                {anamnese.Observacoes && (
                  <div className="mt-4">
                    <h3 className="record-section-title">Observações da anamnese</h3>
                    <div className="record-obs-box">{anamnese.Observacoes}</div>
                  </div>
                )}
              </div>
            ) : (
              <div className="empty-state"><span>Nenhuma ficha de anamnese cadastrada para este paciente.</span></div>
            )}
          </section>

          <ClinicalMedicationsPanel
            patientId={paciente.id}
            legacyMeds={anamnese?.FichaAnamnese_Medicamento || []}
            clinicalMeds={medicamentosClinicos}
            onChanged={load}
          />

          <section className="panel record-sheet record-span-full">
            <div className="panel-heading">
              <div>
                <h2>Plano de Cuidado vigente</h2>
                <p>{planoAtual ? `Atualizado em ${new Date(planoAtual.CriadoEm).toLocaleDateString('pt-BR')} por ${planoAtual.Enfermeira || 'equipe clínica'}${planoAtual.EnfermeiraCoren ? ` (${planoAtual.EnfermeiraCoren})` : ''}` : 'Nenhum plano de cuidado registrado ainda.'}</p>
              </div>
              {planoAtual?.RevisarEm && (
                <span className="pending-badge tone-teal">Revisar em {new Date(`${String(planoAtual.RevisarEm).slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR')}</span>
              )}
            </div>
            {planoAtual ? (
              <div className="record-section">
                {(careRoutine.decubito || careRoutine.hidratacao || careRoutine.dietaVia || careRoutine.curativoFreq || (careRoutine.dispositivos && careRoutine.dispositivos.length > 0)) && (
                  <div className="record-eval-grid" style={{ marginBottom: 12 }}>
                    {careRoutine.decubito && <div><small>MUDANÇA DE DECÚBITO</small><strong>{careRoutine.decubito}</strong></div>}
                    {careRoutine.hidratacao && <div><small>OFERTA HÍDRICA</small><strong>{careRoutine.hidratacao}</strong></div>}
                    {careRoutine.dietaVia && <div><small>DIETA / VIA</small><strong>{careRoutine.dietaVia}</strong></div>}
                    {careRoutine.curativoFreq && <div><small>CURATIVOS</small><strong>{careRoutine.curativoFreq}</strong></div>}
                    {careRoutine.dispositivos && careRoutine.dispositivos.length > 0 && <div><small>DISPOSITIVOS</small><strong>{careRoutine.dispositivos.join(', ')}</strong></div>}
                  </div>
                )}
                <div className="record-eval-grid">
                  <div><small>OBJETIVOS DO CUIDADO</small><div className="record-obs-box mt-1">{planoAtual.Objetivos || 'Não informado'}</div></div>
                  <div><small>CUIDADOS E ORIENTAÇÕES</small><div className="record-obs-box mt-1">{planoAtual.Cuidados || 'Não informado'}</div></div>
                  <div><small>RISCOS E SINAIS DE ALERTA</small><div className="record-obs-box mt-1">{planoAtual.Riscos || 'Não informado'}</div></div>
                  <div><small>CONTATOS DE EMERGÊNCIA</small><div className="record-obs-box mt-1">{planoAtual.Contatos || 'Não informado'}</div></div>
                </div>
                {planosVersoes.length > 1 && (
                  <p className="mt-3 text-xs text-[var(--muted)]">
                    Histórico de revisões: {planosVersoes.length} versões salvas no prontuário.
                  </p>
                )}
              </div>
            ) : (
              <div className="empty-state"><span>Sem plano de cuidado definido.</span></div>
            )}
          </section>
        </div>
      )}

      {/* ABA 3: ESCALAS GERIÁTRICAS */}
      {tab === 'escalas' && (
        <GeriatricScalesPanel
          patientId={paciente.id}
          evaluations={escalasGeriatricas}
          onChanged={load}
        />
      )}

      {/* ABA 4: FOTOS & ANEXOS CLÍNICOS */}
      {tab === 'anexos' && (
        <ClinicalAttachmentsPanel
          patientId={paciente.id}
          attachments={anexos}
          canDelete={canDelete}
          onChanged={load}
        />
      )}

      {/* ABA 3: INTERCORRÊNCIAS & VISITAS */}
      {tab === 'ocorrencias' && (
        <div className="record-context-grid">
          <section className="panel record-sheet">
            <div className="panel-heading">
              <div>
                <h2>Intercorrências clínicas ({intercorrencias.length})</h2>
                <p>Ocorrências registradas especificamente para este paciente.</p>
              </div>
            </div>
            {intercorrencias.length ? (
              <div className="record-incidents-list">
                {intercorrencias.map(inc => {
                  const tone = ['CRITICA', 'ALTA'].includes(inc.Gravidade) ? 'danger' : inc.Gravidade === 'MODERADA' ? 'amber' : 'teal'
                  return (
                    <article key={inc.IntercorrenciaId} className="record-incident-item">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`pending-badge tone-${tone}`}>{inc.Gravidade}</span>
                        <span className="pending-badge tone-blue">{inc.Categoria.replaceAll('_', ' ')}</span>
                        <span className={`pending-badge ${inc.Status === 'RESOLVIDA' ? 'tone-teal' : 'tone-amber'}`}>{inc.Status.replaceAll('_', ' ')}</span>
                        <time className="text-xs text-[var(--subtle)] ml-auto">{new Date(inc.DataHora).toLocaleString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>
                      </div>
                      <p className="mt-2 text-sm text-[var(--ink)]">{inc.Relato}</p>
                      {inc.Conduta && <p className="mt-1 text-xs text-[var(--muted)]"><strong>Conduta:</strong> {inc.Conduta}</p>}
                      {inc.Encaminhamento && <p className="mt-1 text-xs text-[var(--muted)]"><strong>Encaminhamento:</strong> {inc.Encaminhamento}</p>}
                      {inc.Comunicados && <p className="mt-1 text-xs text-[var(--muted)]"><strong>Comunicados:</strong> {inc.Comunicados}</p>}
                      {inc.Desfecho && <p className="mt-1 text-xs text-[var(--muted)]"><strong>Desfecho:</strong> {inc.Desfecho}</p>}
                    </article>
                  )
                })}
              </div>
            ) : (
              <div className="empty-state"><span>Nenhuma intercorrência registrada para este paciente.</span></div>
            )}
          </section>

          <section className="panel record-sheet">
            <div className="panel-heading">
              <div>
                <h2>Histórico de visitas ({visitas.length})</h2>
                <p>{adherenceRate !== null ? `Aderência individual: ${adherenceRate}% (${completedVisits} realizadas de ${plannedVisits} previstas)` : 'Nenhuma visita agendada ainda.'}</p>
              </div>
            </div>
            {visitas.length ? (
              <div className="record-visits-list">
                {visitas.map(v => {
                  const stClass = v.StatusEfetivo === 'VENCIDA' ? 'overdue' : v.StatusEfetivo === 'NAO_REALIZADA' ? 'missed' : v.Status.toLowerCase()
                  return (
                    <article key={v.VisitaId} className="record-visit-row">
                      <div>
                        <strong>{new Date(v.DataHora).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })} · {new Date(v.DataHora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</strong>
                        <small>{v.Enfermeira || 'Equipe clínica'}{v.DuracaoMinutos ? ` · Duração: ${v.DuracaoMinutos} min` : ''}{v.MotivoStatus ? ` · ${v.MotivoStatus}` : ''}</small>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`status-pill compact ${stClass}`}>{v.StatusLabel}</span>
                        {v.EvolucaoId && (
                          <button
                            type="button"
                            className="btn-pastel-confirm small"
                            onClick={() => { setSelectedEvoId(v.EvolucaoId!); setCompareMode(false); setTab('evolucoes') }}
                          >
                            Ver evolução
                          </button>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            ) : (
              <div className="empty-state"><span>Nenhuma visita registrada para este paciente.</span></div>
            )}
          </section>
        </div>
      )}

      {/* Relatório Consolidado exclusivo para Impressão / PDF */}
      {consolidatedPrint && (
        <section className="record-consolidated-sheet">
          <h2>Resumo Consolidado do Prontuário — {paciente.nome} (#{paciente.id})</h2>
          {anamnese && (
            <div className="consolidated-block">
              <h3>Anamnese & Alergias</h3>
              <p><strong>Motivo:</strong> {anamnese.MotivoConsulta || '—'} · <strong>Patologias/Alergias:</strong> {[anamnese.Patologias, anamnese.OutrosPatologias].filter(Boolean).join(', ') || '—'}</p>
            </div>
          )}
          {planoAtual && (
            <div className="consolidated-block">
              <h3>Plano de Cuidado Vigente</h3>
              <p><strong>Objetivos:</strong> {planoAtual.Objetivos || '—'}</p>
              <p><strong>Cuidados:</strong> {planoAtual.Cuidados || '—'}</p>
              <p><strong>Riscos:</strong> {planoAtual.Riscos || '—'}</p>
            </div>
          )}
          {escalasGeriatricas.length > 0 && (
            <div className="consolidated-block">
              <h3>Escalas Geriátricas Recentes</h3>
              <ul>
                {escalasGeriatricas.slice(0, 8).map(sc => (
                  <li key={sc.AvaliacaoId}>{new Date(sc.DataHora).toLocaleDateString('pt-BR')} · <strong>{sc.Tipo}</strong>: {sc.Pontuacao} pts — {sc.Classificacao} ({sc.Enfermeira || 'Equipe'})</li>
                ))}
              </ul>
            </div>
          )}
          <div className="consolidated-block">
            <h3>Evoluções Clínicas ({evolutions.length})</h3>
            {evolutions.slice(0, 30).map(ev => (
              <div key={ev.EvolucaoId} className="consolidated-evo">
                <strong>{new Date(ev.DataHora).toLocaleString('pt-BR')} · {ev.EnfermeiraNomeCompleto || ev.Enfermeira || 'Equipe'}{ev.EnfermeiraCoren ? ` (${ev.EnfermeiraCoren})` : ''}</strong>
                <p>
                  {[ev.PressaoArterial && `PA ${ev.PressaoArterial}`, ev.Spo2 && `SpO₂ ${ev.Spo2}%`, ev.FrequenciaCardiaca && `FC ${ev.FrequenciaCardiaca}`, ev.Temperatura && `Temp ${ev.Temperatura}°C`, ev.FrequenciaRespiratoria && `FR ${ev.FrequenciaRespiratoria}`, ev.Hgt && `HGT ${ev.Hgt}`].filter(Boolean).join(' · ') || 'Sem vitais'}
                </p>
                {ev.Observacoes && <p>{ev.Observacoes}</p>}
              </div>
            ))}
          </div>
          {printFooter && (
            <footer className="record-print-signature">
              <small>{printFooter}</small>
            </footer>
          )}
        </section>
      )}
      {editingEvo && (
        <EditEvolutionModal
          patientId={patientId}
          patientName={paciente.nome}
          evolution={editingEvo}
          onClose={() => setEditingEvo(null)}
          onSaved={async message => {
            setEditingEvo(null)
            setNotice(message)
            await load()
          }}
        />
      )}
    </section>
  )
}
