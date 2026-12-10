'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, AlertTriangle, Bell, BellRing, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Clock3, HeartPulse, KeyRound, LogOut, MapPin, Moon, Pencil, Plus, Route, Search, Settings, ShieldAlert, ShieldCheck, Sun, Trash2, UserRound, UsersRound, WifiOff, X } from 'lucide-react'
import PatientWorkspace from './patient-workspace'
import ReportsWorkspace from './reports-workspace'
import VisitCalendar, { type CalendarViewMode } from './visit-calendar'
import PendingWorkspace, { type ClinicalNotification } from './pending-workspace'
import IntercurrenceWorkspace from './intercurrence-workspace'
import AccessWorkspace from './access-workspace'
import SettingsWorkspace from './settings-workspace'
import MedicalRecordWorkspace from './medical-record-workspace'
import { parseCareRoutine, type CarePlan, type CarePlanDraft } from './care-plan-workspace'
import { getEffectiveVisitStatus, getVisitStatusLabel, isVisitMissedOrOverdue, isVisitOverdue } from '@/lib/visitScheduleRules'
import { buildWhatsAppInviteUrl, formatPhoneForClientesDb, pickBestVisitPhone } from '@/lib/whatsappInvite'
import { ClinicalSettings, DEFAULT_CLINICAL_SETTINGS, getEffectiveVisitIntervalMinutes } from '@/lib/clinicalSettingsShared'
import WhatsAppIcon from './whatsapp-icon'

type Patient = { id: number; responsavel_id?: number; nome?: string; razao?: string; cpf_cnpj?: string | null; data_nascimento?: string; sexo?: string; telefone?: string; celular?: string; endereco?: string; bairro?: string; cidade?: string; segmento?: string; status?: string; responsavel_nome?: string; email?: string; patologias?: string; escala_id?: number | null; escala_inicio?: string | null; escala_fim?: string | null; escala_responsavel?: string | null; escala_contratante?: string | null; escala_cuidadores?: { id: number; nome: string }[] }
type Visit = { VisitaId: number; CodCli: number; NomePaciente?: string; Endereco?: string; Bairro?: string; Cidade?: string; ResponsavelCodCli?: number | null; ResponsavelNome?: string | null; TelefoneWhatsApp?: string | null; TelefoneExibicao?: string | null; TelefoneOrigem?: 'responsavel' | 'paciente' | null; DataHora: string; Status: string; Enfermeira?: string; EnfermeiraCodUsu?: number; IniciadoEm?: string | null; FinalizadoEm?: string | null; MotivoStatus?: string | null; TokenConfirmacao?: string | null; RespostaCliente?: string | null; RespostaClienteEm?: string | null; ConviteWhatsAppEm?: string | null; EvolucaoNoDiaId?: number | null }
type Nurse = { id: number; nome: string }
type ActiveScale = { id: number; codCli: number; idoso?: string; contratante?: string; status?: string; dataInicio?: string; dataFim?: string; responsavel?: string | null; cuidadores?: { id: number; nome: string }[] }
type Evolution = { EvolucaoId: number; CodCli: number; DataHora: string; Enfermeira?: string; PressaoArterial?: string; Spo2?: string; FrequenciaCardiaca?: string; Temperatura?: string; FrequenciaRespiratoria?: string; Hgt?: string; Consciencia?: string; CondicaoGeral?: string; Pele?: string; Observacoes?: string; PossuiLpp?: string; LocalizacaoLpp?: string; GrauLpp?: string; Curativos?: string; Lesoes?: string; Satisfacao?: string; SatisfacaoMonitoramentoSemana?: number | null; SatisfacaoMonitoramentoFimSemana?: number | null; SatisfacaoEquipeManha?: number | null; SatisfacaoEquipeTarde?: number | null; SatisfacaoMonitoramentoComunicacao?: number | null; SatisfacaoSuporteEnfermagem?: number | null; SatisfacaoCuidadoresDia?: number | null; SatisfacaoCuidadoresNoite?: number | null }
type MedicalProfile = { MotivoConsulta?: string; Patologias?: string; OutrosPatologias?: string; HistoricoFamiliar?: string; FichaAnamnese_Medicamento?: { MedicamentoId: number; Nome?: string; Dose?: string; Horarios?: string; Motivo?: string }[] }
type User = { id?: number; nome?: string; email?: string; perfil?: string; role?: string; podeExcluir?: boolean; isOtavio?: boolean }
type Form = { pa: string; spo2: string; fc: string; temperatura: string; fr: string; hgt: string; consciencia: string; condicaoGeral: string; pele: string[]; observacoes: string; lpp: string; localizacaoLpp: string; grauLpp: string; curativos: string[]; lesoes: string; satisfacao: string; satisfacaoMonitoramentoComunicacao: number; satisfacaoSuporteEnfermagem: number; satisfacaoCuidadoresDia: number; satisfacaoCuidadoresNoite: number }

const blankForm: Form = { pa: '', spo2: '', fc: '', temperatura: '', fr: '', hgt: '', consciencia: '', condicaoGeral: '', pele: [], observacoes: '', lpp: '', localizacaoLpp: '', grauLpp: '', curativos: [], lesoes: '', satisfacao: '', satisfacaoMonitoramentoComunicacao: 0, satisfacaoSuporteEnfermagem: 0, satisfacaoCuidadoresDia: 0, satisfacaoCuidadoresNoite: 0 }

function hasFormContent(value: Form) {
  return Object.values(value).some(item => Array.isArray(item) ? item.length > 0 : item !== '' && item !== 0)
}
function localDraftStorageKey(userId: number | undefined, patientId: number) {
  return `cuidaamor-draft:${userId || 'anon'}:${patientId}`
}
function readLocalDraft(userId: number | undefined, patientId: number): { form: Form; updatedAt: number; visitId: number | null } | null {
  try {
    const raw = window.localStorage.getItem(localDraftStorageKey(userId, patientId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || !parsed.form || typeof parsed.form !== 'object') return null
    const merged: Form = { ...blankForm, ...parsed.form }
    if (!hasFormContent(merged)) return null
    return { form: merged, updatedAt: Number(parsed.updatedAt) || 0, visitId: Number(parsed.visitId) > 0 ? Number(parsed.visitId) : null }
  } catch { return null }
}
function writeLocalDraft(userId: number | undefined, patientId: number, value: Form, visitId: number | null) {
  try {
    if (!hasFormContent(value)) {
      window.localStorage.removeItem(localDraftStorageKey(userId, patientId))
      return
    }
    window.localStorage.setItem(localDraftStorageKey(userId, patientId), JSON.stringify({ form: value, updatedAt: Date.now(), visitId }))
  } catch { /* Ignore storage quota/privacy mode errors */ }
}
function clearLocalDraft(userId: number | undefined, patientId: number) {
  try { window.localStorage.removeItem(localDraftStorageKey(userId, patientId)) } catch { /* Ignore */ }
}
const blankCarePlan: CarePlanDraft = { Objetivos: '', Cuidados: '', Riscos: '', Contatos: '', RevisarEm: '', RotinaChecklist: {} }
const menu = [{ key: 'agenda', label: 'Agenda', icon: CalendarDays }, { key: 'pacientes', label: 'Pacientes', icon: UsersRound }, { key: 'pendencias', label: 'Pendências', icon: BellRing }, { key: 'intercorrencias', label: 'Intercorrências', icon: ShieldAlert }]
const statusLabels: Record<string, string> = { PENDENTE: 'Aguardando confirmação', CONFIRMADA: 'Confirmada', EM_ATENDIMENTO: 'Em atendimento', CANCELADA: 'Cancelada', NAO_REALIZADA: 'Não realizada', REALIZADA: 'Realizada' }
const quickRegularizeReasons = [
  'Paciente ou familiar ausente',
  'Indisponibilidade da enfermeira',
  'Solicitação da família',
  'Paciente hospitalizado',
  'Horário expirado sem atendimento',
]

class ApiError extends Error {
  status: number
  code?: string
  canConfirm?: boolean
  intervalMinutes?: number
  constructor(message: string, status: number, payload?: Record<string, any>) {
    super(message)
    this.status = status
    this.code = payload?.codigo
    this.canConfirm = Boolean(payload?.podeConfirmar)
    this.intervalMinutes = typeof payload?.intervaloMinutos === 'number' ? payload.intervaloMinutos : undefined
  }
}

async function api(path: string, init?: RequestInit) {
  const response = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) }, cache: 'no-store' })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new ApiError(result.mensagem || result.message || 'Não foi possível completar a solicitação.', response.status, result)
  return result
}

function dayKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
function prettyDate(date: Date, options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) { return new Intl.DateTimeFormat('pt-BR', options).format(date) }
function scaleDateLabel(value?: string | null) {
  if (!value) return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value).slice(0, 10) : date.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}
function initials(name: string) { return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() }
function years(date?: string) { if (!date) return null; const born = new Date(`${date.slice(0, 10)}T12:00:00`); if (Number.isNaN(+born)) return null; let age = new Date().getFullYear() - born.getFullYear(); if (new Date().getMonth() < born.getMonth() || (new Date().getMonth() === born.getMonth() && new Date().getDate() < born.getDate())) age--; return age }
function addressQuery(address?: string, neighborhood?: string, city?: string) { return [address, neighborhood, city].filter(Boolean).join(', ') }
function mapsUrl(address: string) { return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` }
function wazeUrl(address: string) { return `https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes` }
function dayRouteUrl(visits: Visit[]) {
  const destinations = visits
    .filter(visit => ['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO'].includes(visit.Status))
    .map(visit => addressQuery(visit.Endereco, visit.Bairro, visit.Cidade))
    .filter(Boolean)
  if (!destinations.length) return ''
  const capped = destinations.slice(0, 10)
  const params = new URLSearchParams({ api: '1', destination: capped[capped.length - 1]!, travelmode: 'driving' })
  if (capped.length > 1) params.set('waypoints', capped.slice(0, -1).join('|'))
  return `https://www.google.com/maps/dir/?${params.toString()}`
}
function neighborhoodLabel(value?: string) { return value?.trim().replace(/\s+/g, ' ') || 'Bairro não informado' }
function neighborhoodKey(value?: string) { return neighborhoodLabel(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLocaleUpperCase('pt-BR') }
function bookingPatientLabel(patient: Patient) {
  const fullName = (patient.nome || patient.razao || `Idoso #${patient.id}`).trim()
  const patientFirstName = fullName.split(/\s+/)[0]?.toLocaleUpperCase('pt-BR') || 'SEM'
  const responsibleFirstName = patient.responsavel_nome?.trim().split(/\s+/)[0]?.toLocaleUpperCase('pt-BR')
  const responsibleLabel = responsibleFirstName && !['NÃO', 'NAO', 'SEM'].includes(responsibleFirstName) ? responsibleFirstName : patientFirstName
  return `${responsibleLabel} / ${patientFirstName} - ${fullName}`
}
function searchKey(value?: string) { return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim() }

export default function AtendimentoClinico() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [loginBusy, setLoginBusy] = useState(false)
  const [view, setView] = useState<'agenda' | 'pacientes' | 'pendencias' | 'intercorrencias' | 'relatorios' | 'acessos' | 'configuracoes' | 'prontuario'>('agenda')
  const [recordPatientId, setRecordPatientId] = useState<number | null>(null)
  const [recordEvolutionId, setRecordEvolutionId] = useState<number | null>(null)
  const [recordReturnView, setRecordReturnView] = useState<'agenda' | 'pacientes' | 'pendencias' | 'intercorrencias' | 'relatorios' | 'acessos' | 'configuracoes'>('agenda')
  const [clinicalSettings, setClinicalSettings] = useState<ClinicalSettings>(DEFAULT_CLINICAL_SETTINGS)
  const [bookingConflict, setBookingConflict] = useState<{ message: string; canConfirm: boolean } | null>(null)
  const [patients, setPatients] = useState<Patient[]>([])
  const [patientSearchResults, setPatientSearchResults] = useState<Patient[]>([])
  const [selectedPatientRecord, setSelectedPatientRecord] = useState<Patient | null>(null)
  const patientSearchRequestId = useRef(0)
  const [bookingCandidates, setBookingCandidates] = useState<Patient[]>([])
  const [bookingPatientRecords, setBookingPatientRecords] = useState<Record<string, Patient>>({})
  const [bookingCandidatesLoading, setBookingCandidatesLoading] = useState(false)
  const [patientSearch, setPatientSearch] = useState('')
  const [activeSuggestion, setActiveSuggestion] = useState(0)
  const [patientId, setPatientId] = useState<number | null>(null)
  const [visits, setVisits] = useState<Visit[]>([])
  const [visitsLoading, setVisitsLoading] = useState(true)
  const [visitsError, setVisitsError] = useState('')
  const visitsRequestId = useRef(0)
  const [nurses, setNurses] = useState<Nurse[]>([])
  const [notifications, setNotifications] = useState<ClinicalNotification[]>([])
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [evolutions, setEvolutions] = useState<Evolution[]>([])
  const [evolutionsPatientId, setEvolutionsPatientId] = useState<number | null>(null)
  const [medicalProfile, setMedicalProfile] = useState<MedicalProfile | null>(null)
  const [medicalProfilePatientId, setMedicalProfilePatientId] = useState<number | null>(null)
  const [carePlan, setCarePlan] = useState<CarePlan | null>(null)
  const [carePlanPatientId, setCarePlanPatientId] = useState<number | null>(null)
  const [carePlanVersions, setCarePlanVersions] = useState<CarePlan[]>([])
  const [carePlanDraft, setCarePlanDraft] = useState(blankCarePlan)
  const [savingCarePlan, setSavingCarePlan] = useState(false)
  const carePlanRequestId = useRef(0)
  const evolutionsRequestId = useRef(0)
  const medicalProfileRequestId = useRef(0)
  const [activeVisitId, setActiveVisitId] = useState<number | null>(null)
  const [activeDraftNurseId, setActiveDraftNurseId] = useState<number | null>(null)
  const [draftOwnerName, setDraftOwnerName] = useState<string | null>(null)
  const draftDirtyRef = useRef(false)
  const currentPatientIdRef = useRef<number | null>(null)
  const [selectedDate, setSelectedDate] = useState(dayKey(new Date()))
  const [calendarMonth, setCalendarMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [calendarView, setCalendarView] = useState<CalendarViewMode>('month')
  const [regularizeModal, setRegularizeModal] = useState<{ visit: Visit; status: 'NAO_REALIZADA' | 'CANCELADA' } | null>(null)
  const [regularizeMotivo, setRegularizeMotivo] = useState('')
  const [regularizing, setRegularizing] = useState(false)
  const [phoneModal, setPhoneModal] = useState<{ visit: Visit; step: 'ask' | 'form'; target: 'responsavel' | 'paciente'; value: string; saving: boolean } | null>(null)
  const [bookingPatient, setBookingPatient] = useState('')
  const [bookingPatients, setBookingPatients] = useState<string[]>([])
  const [bookingNeighborhood, setBookingNeighborhood] = useState('')
  const [bookingNeighborhoodSearch, setBookingNeighborhoodSearch] = useState('')
  const [bookingNeighborhoodOpen, setBookingNeighborhoodOpen] = useState(false)
  const [activeBookingNeighborhoodSuggestion, setActiveBookingNeighborhoodSuggestion] = useState(0)
  const [bookingPatientSearch, setBookingPatientSearch] = useState('')
  const [bookingNurse, setBookingNurse] = useState('')
  const [bookingDate, setBookingDate] = useState(dayKey(new Date()))
  const [bookingTime, setBookingTime] = useState('09:00')
  const [bookingVisitId, setBookingVisitId] = useState<number | null>(null)
  const [bookingOpen, setBookingOpen] = useState(false)
  const [neighborhoodFilter, setNeighborhoodFilter] = useState('')
  const [nurseFilter, setNurseFilter] = useState('')
  const [clockNow, setClockNow] = useState(() => new Date())
  const [completedSummary, setCompletedSummary] = useState<{ text: string; phoneWa?: string | null; phoneDisplay?: string | null; recipientName?: string | null } | null>(null)
  const [summaryCopied, setSummaryCopied] = useState(false)
  const [form, setForm] = useState<Form>(blankForm)
  const [formDrafts, setFormDrafts] = useState<Record<string, Form>>({})
  const [draftReadyKey, setDraftReadyKey] = useState('')
  const [draftState, setDraftState] = useState<'clean' | 'loading' | 'saving' | 'saved' | 'offline' | 'error'>('clean')
  const savedDraftKeys = useRef(new Set<string>())
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [isOnline, setIsOnline] = useState(true)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const isAdmin = user?.perfil === '3' || ['ADMIN', 'ADM'].includes(String(user?.role || '').toUpperCase())
  const canDeleteRecords = Boolean(user?.podeExcluir || user?.isOtavio)
  const navigation = isAdmin
    ? [
        ...menu,
        { key: 'relatorios', label: 'Relatórios', icon: ClipboardList },
        { key: 'acessos', label: 'Acessos', icon: KeyRound },
        { key: 'configuracoes', label: 'Configurações', icon: Settings },
      ]
    : menu

  const loadSettings = useCallback(async () => {
    try {
      const result = await api('/api/atendimento-clinico/configuracoes')
      if (result.configuracoes) setClinicalSettings(result.configuracoes)
    } catch { /* Mantém defaults seguros se indisponível */ }
  }, [])

  const loadPatients = useCallback(async () => {
    const params = new URLSearchParams(window.location.search)
    const recordFromUrl = Number(params.get('prontuario'))
    if (recordFromUrl > 0) {
      const evFromUrl = Number(params.get('evolucao'))
      setRecordPatientId(recordFromUrl)
      setRecordEvolutionId(evFromUrl > 0 ? evFromUrl : null)
      setRecordReturnView('agenda')
      setView('prontuario')
      setLoaded(true)
      return
    }
    const fromUrl = Number(params.get('paciente'))
    if (!fromUrl) { setLoaded(true); return }
    setView('pacientes')
    try {
      const result = await api(`/api/pacientes?data=${dayKey(new Date())}&limit=8&busca=${fromUrl}`)
      const linkedPatient: Patient | undefined = (result.data || result.clientes || []).find((item: Patient) => item.id === fromUrl)
      if (linkedPatient) {
        setPatients(current => current.some(item => item.id === linkedPatient.id) ? current : [...current, linkedPatient])
        setPatientSearchResults([linkedPatient])
        setSelectedPatientRecord(linkedPatient)
        currentPatientIdRef.current = fromUrl
        setPatientId(fromUrl)
      }
    } finally { setLoaded(true) }
  }, [])

  useEffect(() => {
    if (!authenticated || !bookingOpen || bookingVisitId) return
    let current = true
    const neighborhood = bookingNeighborhood || bookingNeighborhoodSearch.trim()
    const query = bookingPatientSearch.trim()
    const hasSearch = Boolean(query || neighborhood)
    if (!hasSearch) { setBookingCandidates([]); setBookingCandidatesLoading(false); return }
    setBookingCandidatesLoading(true)
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ data: bookingDate, limit: '50' })
      if (neighborhood) params.set('bairro', neighborhood)
      if (query) params.set('busca', query)
      if (bookingNeighborhood) params.set('bairroExato', '1')
      api(`/api/pacientes?${params.toString()}`)
        .then(result => {
          if (!current) return
          const found: Patient[] = result.data || result.clientes || []
          setBookingCandidates(found)
          setBookingPatientRecords(previous => ({ ...previous, ...Object.fromEntries(found.map(item => [String(item.id), item])) }))
        })
        .catch(cause => { if (current) setError(cause instanceof Error ? cause.message : 'Não foi possível conferir as escalas desta data.') })
        .finally(() => { if (current) setBookingCandidatesLoading(false) })
    }, 250)
    return () => { current = false; window.clearTimeout(timer) }
  }, [authenticated, bookingDate, bookingNeighborhood, bookingNeighborhoodSearch, bookingOpen, bookingPatientSearch, bookingVisitId])

  const loadVisits = useCallback(async (silent = false) => {
    const requestId = ++visitsRequestId.current
    const rangeStart = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), -6)
    const rangeEnd = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 7)
    const start = dayKey(rangeStart)
    const end = dayKey(rangeEnd)
    if (!silent) {
      setVisitsLoading(true)
      setVisitsError('')
    }
    try {
      const result = await api(`/api/atendimento-clinico/visitas?inicio=${start}&fim=${end}`)
      if (requestId !== visitsRequestId.current) return
      setVisits(result.visitas || [])
      setNurses(result.enfermeiras || [])
    } catch (cause) {
      if (requestId !== visitsRequestId.current) return
      const message = cause instanceof Error ? cause.message : 'Não foi possível carregar as visitas.'
      if (!silent) setVisitsError(message)
      throw cause
    } finally {
      if (!silent && requestId === visitsRequestId.current) setVisitsLoading(false)
    }
  }, [calendarMonth])

  const loadNotifications = useCallback(async () => {
    const result = await api('/api/atendimento-clinico/notificacoes')
    setNotifications(result.notificacoes || [])
  }, [])

  const loadEvolutions = useCallback(async (id: number) => {
    const requestId = ++evolutionsRequestId.current
    setEvolutions([])
    setEvolutionsPatientId(null)
    try {
      const result = await api(`/api/atendimento-clinico/pacientes/${id}/evolucoes`)
      if (requestId !== evolutionsRequestId.current) return
      setEvolutions(result.evolucoes || [])
      setEvolutionsPatientId(id)
    } catch (cause) {
      if (requestId !== evolutionsRequestId.current) return
      throw cause
    }
  }, [])
  const loadMedicalProfile = useCallback(async (id: number) => {
    const requestId = ++medicalProfileRequestId.current
    setMedicalProfile(null)
    setMedicalProfilePatientId(null)
    try {
      const result = await api(`/api/clientes/${id}/anamnese`)
      if (requestId !== medicalProfileRequestId.current) return
      setMedicalProfile(result.anamnese || null)
      setMedicalProfilePatientId(id)
    } catch (cause) {
      if (requestId !== medicalProfileRequestId.current) return
      throw cause
    }
  }, [])
  const loadCarePlan = useCallback(async (id: number) => {
    const requestId = ++carePlanRequestId.current
    setCarePlan(null)
    setCarePlanPatientId(id)
    setCarePlanVersions([])
    setCarePlanDraft(blankCarePlan)
    try {
      const result = await api(`/api/atendimento-clinico/pacientes/${id}/plano`)
      if (requestId !== carePlanRequestId.current) return
      const plan: CarePlan | null = result.plano || null
      setCarePlan(plan)
      setCarePlanPatientId(id)
      setCarePlanVersions(result.versoes || (plan ? [plan] : []))
      if (plan) setCarePlanDraft({ Objetivos: plan.Objetivos || '', Cuidados: plan.Cuidados || '', Riscos: plan.Riscos || '', Contatos: plan.Contatos || '', RevisarEm: plan.RevisarEm ? String(plan.RevisarEm).slice(0, 10) : '', RotinaChecklist: parseCareRoutine(plan.RotinaChecklist) })
    } catch (cause) {
      if (requestId !== carePlanRequestId.current) return
      throw cause
    }
  }, [])

  useEffect(() => {
    const savedTheme = window.localStorage.getItem('cuidaamor-clinical-theme') || window.localStorage.getItem('softcare-clinical-theme')
    if (savedTheme === 'dark' || savedTheme === 'light') setTheme(savedTheme)
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.localStorage.setItem('cuidaamor-clinical-theme', theme)
  }, [theme])
  useEffect(() => {
    api('/api/auth/session').then(result => { setUser(result.user || null); setAuthenticated(true) }).catch(() => setAuthenticated(false))
  }, [])
  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/service-worker.js').catch(() => undefined)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])
  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => { if (authenticated) loadPatients().catch(e => setError(e.message)) }, [authenticated, loadPatients])
  useEffect(() => { if (authenticated) void loadSettings() }, [authenticated, loadSettings])
  useEffect(() => {
    if (!authenticated || view !== 'pacientes') return
    const query = patientSearch.trim()
    const acceptsQuery = query.length >= 2 || /^\d{1,10}$/.test(query.replace(/^#/, ''))
    const requestId = ++patientSearchRequestId.current
    if (!acceptsQuery) { setPatientSearchResults([]); setLoaded(true); return }
    let current = true
    setLoaded(false)
    setPatientSearchResults([])
    setError('')
    const timer = window.setTimeout(() => {
      api(`/api/pacientes?data=${dayKey(new Date())}&limit=8&busca=${encodeURIComponent(query)}`)
        .then(result => {
          if (!current || requestId !== patientSearchRequestId.current) return
          const found: Patient[] = result.data || result.clientes || []
          setPatientSearchResults(found)
          setPatients(previous => {
            const byId = new Map(previous.map(item => [item.id, item]))
            found.forEach(item => byId.set(item.id, item))
            return Array.from(byId.values())
          })
        })
        .catch(cause => { if (current && requestId === patientSearchRequestId.current) { setPatientSearchResults([]); setError(cause instanceof Error ? cause.message : 'Não foi possível pesquisar idosos.') } })
        .finally(() => { if (current && requestId === patientSearchRequestId.current) setLoaded(true) })
    }, 250)
    return () => { current = false; window.clearTimeout(timer) }
  }, [authenticated, patientSearch, view])
  useEffect(() => { if (authenticated && view === 'agenda') loadVisits().catch(e => setError(e.message)) }, [authenticated, view, loadVisits])
  useEffect(() => {
    if (!authenticated) return
    loadNotifications().catch(e => setError(e.message))
    const timer = window.setInterval(() => loadNotifications().catch(() => undefined), 60_000)
    return () => window.clearInterval(timer)
  }, [authenticated, loadNotifications])
  useEffect(() => { if (authenticated && patientId) { loadEvolutions(patientId).catch(e => setError(e.message)); loadMedicalProfile(patientId).catch(() => setMedicalProfile(null)); loadCarePlan(patientId).catch(e => setError(e.message)) } }, [authenticated, patientId, loadEvolutions, loadMedicalProfile, loadCarePlan])

  useEffect(() => {
    if (!authenticated || !patientId) return
    const key = `${patientId}:${activeVisitId || 'paciente'}`
    let current = true
    setDraftReadyKey('')
    setDraftState('loading')
    setDraftOwnerName(null)
    draftDirtyRef.current = false
    const params = new URLSearchParams()
    if (activeVisitId && activeVisitId > 0) params.set('visitaId', String(activeVisitId))
    if (activeDraftNurseId && activeDraftNurseId > 0) params.set('enfermeiraCodUsu', String(activeDraftNurseId))
    const suffix = params.toString() ? `?${params.toString()}` : ''
    const localDraft = readLocalDraft(user?.id, patientId)
    api(`/api/atendimento-clinico/pacientes/${patientId}/evolucoes/rascunho${suffix}`)
      .then(result => {
        if (!current) return
        const serverForm = result.dados && typeof result.dados === 'object' ? ({ ...blankForm, ...(result.dados as Partial<Form>) }) : null
        const serverHasContent = Boolean(serverForm && hasFormContent(serverForm))
        const serverUpdatedAt = result.atualizadoEm ? new Date(result.atualizadoEm).getTime() : 0
        const isReadOnlyOtherNurse = Boolean(result.somenteLeitura)
        if (!isReadOnlyOtherNurse && localDraft && (!serverHasContent || localDraft.updatedAt > serverUpdatedAt + 2000)) {
          setForm(localDraft.form)
          setFormDrafts(existing => ({ ...existing, [key]: localDraft.form }))
          draftDirtyRef.current = true
          setDraftState(navigator.onLine ? 'saving' : 'offline')
        } else if (serverHasContent && serverForm) {
          setForm(serverForm)
          setFormDrafts(existing => ({ ...existing, [key]: serverForm }))
          if (!isReadOnlyOtherNurse) {
            savedDraftKeys.current.add(key)
            writeLocalDraft(user?.id, patientId, serverForm, activeVisitId)
          }
          setDraftOwnerName(isReadOnlyOtherNurse ? (result.enfermeiraNome || 'Outra profissional') : null)
          setDraftState('saved')
        } else {
          setForm(blankForm)
          setDraftState('clean')
        }
      })
      .catch(() => {
        if (!current) return
        if (localDraft) {
          setForm(localDraft.form)
          setFormDrafts(existing => ({ ...existing, [key]: localDraft.form }))
          draftDirtyRef.current = true
          setDraftState(navigator.onLine ? 'error' : 'offline')
        } else {
          setDraftState(navigator.onLine ? 'error' : 'offline')
        }
      })
      .finally(() => { if (current) setDraftReadyKey(key) })
    return () => { current = false }
  }, [authenticated, patientId, activeVisitId, activeDraftNurseId, user?.id])

  useEffect(() => {
    if (!authenticated || !patientId) return
    const key = `${patientId}:${activeVisitId || 'paciente'}`
    if (draftReadyKey !== key || saving || !draftDirtyRef.current) return
    const hasContent = hasFormContent(form)
    const suffix = activeVisitId ? `?visitaId=${activeVisitId}` : ''
    if (!hasContent) {
      setDraftState('clean')
      draftDirtyRef.current = false
      clearLocalDraft(user?.id, patientId)
      if (savedDraftKeys.current.has(key)) {
        savedDraftKeys.current.delete(key)
        void fetch(`/api/atendimento-clinico/pacientes/${patientId}/evolucoes/rascunho${suffix}`, { method: 'DELETE', keepalive: true }).catch(() => undefined)
      }
      return
    }
    writeLocalDraft(user?.id, patientId, form, activeVisitId)
    if (!isOnline) {
      setDraftState('offline')
      return
    }
    setDraftState('saving')
    let flushed = false
    const persistNow = () => {
      if (flushed) return
      flushed = true
      void fetch(`/api/atendimento-clinico/pacientes/${patientId}/evolucoes/rascunho`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitaId: activeVisitId, dados: form }),
        keepalive: true,
      }).catch(() => undefined)
    }
    const timer = window.setTimeout(() => {
      flushed = true
      api(`/api/atendimento-clinico/pacientes/${patientId}/evolucoes/rascunho`, { method: 'PUT', body: JSON.stringify({ visitaId: activeVisitId, dados: form }) })
        .then(() => { savedDraftKeys.current.add(key); draftDirtyRef.current = false; setDraftState('saved') })
        .catch(() => setDraftState(navigator.onLine ? 'error' : 'offline'))
    }, 900)
    const onBeforeUnload = () => { if (draftDirtyRef.current) persistNow() }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('beforeunload', onBeforeUnload)
      if (!flushed && draftDirtyRef.current) persistNow()
    }
  }, [authenticated, patientId, activeVisitId, form, draftReadyKey, saving, isOnline, user?.id])

  const patient = selectedPatientRecord?.id === patientId ? selectedPatientRecord : patients.find(item => item.id === patientId) || null
  const patientScale: ActiveScale | undefined = patient?.escala_id ? {
    id: Number(patient.escala_id), codCli: patient.id, idoso: patient.nome || patient.razao,
    contratante: patient.escala_contratante || undefined, status: 'ATIVO',
    dataInicio: scaleDateLabel(patient.escala_inicio), dataFim: scaleDateLabel(patient.escala_fim),
    responsavel: patient.escala_responsavel, cuidadores: patient.escala_cuidadores || [],
  } : undefined
  const filteredPatients = useMemo(() => {
    return patientSearch.trim() ? patientSearchResults.slice(0, 8) : []
  }, [patientSearchResults, patientSearch])
  const regionOptions = useMemo(() => {
    const unique = new Map<string, string>()
    visits.forEach(visit => { if (visit.Bairro?.trim()) unique.set(neighborhoodKey(visit.Bairro), neighborhoodLabel(visit.Bairro)) })
    return Array.from(unique.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [visits])
  useEffect(() => {
    if (!visitsLoading && !visitsError && neighborhoodFilter && !regionOptions.some(name => neighborhoodKey(name) === neighborhoodKey(neighborhoodFilter))) {
      setNeighborhoodFilter('')
    }
  }, [neighborhoodFilter, regionOptions, visitsError, visitsLoading])
  const visibleVisits = useMemo(() => visits.filter(visit => {
    const byRegion = !neighborhoodFilter || neighborhoodKey(visit.Bairro) === neighborhoodKey(neighborhoodFilter)
    const byNurse = !nurseFilter || String(visit.EnfermeiraCodUsu || '') === nurseFilter
    return byRegion && byNurse
  }), [visits, neighborhoodFilter, nurseFilter])
  const dayVisits = useMemo(() => visitsLoading || visitsError ? [] : visibleVisits.filter(visit => dayKey(new Date(visit.DataHora)) === selectedDate), [visibleVisits, selectedDate, visitsError, visitsLoading])
  const nextVisit = useMemo(() => visitsLoading || visitsError ? null : visits.filter(visit => dayKey(new Date(visit.DataHora)) === dayKey(clockNow) && ['CONFIRMADA', 'PENDENTE', 'EM_ATENDIMENTO'].includes(visit.Status) && !isVisitOverdue(visit.Status, visit.DataHora, clockNow) && (visit.Status === 'EM_ATENDIMENTO' || new Date(visit.DataHora).getTime() >= clockNow.getTime())).sort((a, b) => +new Date(a.DataHora) - +new Date(b.DataHora))[0] || null, [visits, clockNow, visitsError, visitsLoading])
  const bookingGroups = useMemo(() => {
    const groups = new Map<string, { neighborhood: string; patients: Patient[] }>()
    bookingCandidates.forEach(item => {
      const neighborhood = neighborhoodLabel(item.bairro)
      const key = neighborhoodKey(neighborhood)
      const group = groups.get(key) || { neighborhood, patients: [] }
      group.patients.push(item)
      groups.set(key, group)
    })
    return Array.from(groups.values()).sort((a, b) => a.neighborhood.localeCompare(b.neighborhood, 'pt-BR'))
  }, [bookingCandidates])
  const bookingNeighborhoodSuggestions = useMemo(() => {
    const query = searchKey(bookingNeighborhoodSearch)
    if (!query || bookingNeighborhood) return []
    return bookingGroups.filter(group => searchKey(group.neighborhood).includes(query)).slice(0, 8)
  }, [bookingGroups, bookingNeighborhood, bookingNeighborhoodSearch])
  const selectedBookingGroup = useMemo(() => bookingNeighborhood ? {
    neighborhood: bookingNeighborhood,
    patients: bookingCandidates.filter(item => neighborhoodKey(item.bairro) === neighborhoodKey(bookingNeighborhood)),
  } : undefined, [bookingCandidates, bookingNeighborhood])
  function getBookingPatient(id: number | string) {
    return bookingPatientRecords[String(id)] || bookingCandidates.find(item => String(item.id) === String(id)) || patients.find(item => String(item.id) === String(id))
  }
  const bookingGroupPatients = useMemo(() => {
    const source = selectedBookingGroup ? selectedBookingGroup.patients : bookingCandidates
    const query = searchKey(bookingPatientSearch)
    if (!query) return selectedBookingGroup ? source.slice(0, 30) : []
    const digits = bookingPatientSearch.replace(/\D/g, '')
    const codeQuery = bookingPatientSearch.trim().replace(/^#/, '')
    return source.filter(item => {
      const nameMatches = searchKey(`${bookingPatientLabel(item)} ${item.nome || ''} ${item.razao || ''} ${item.responsavel_nome || ''}`).includes(query)
      const codeMatches = /^\d+$/.test(codeQuery) && String(item.id).includes(codeQuery)
      const cpfDigits = String(item.cpf_cnpj || '').replace(/\D/g, '')
      const cpfMatches = digits.length >= 3 && cpfDigits.includes(digits)
      return nameMatches || codeMatches || cpfMatches
    }).slice(0, 20)
  }, [bookingCandidates, bookingPatientSearch, selectedBookingGroup])
  const bookingSelection = bookingPatients.length ? bookingPatients : bookingPatient ? [bookingPatient] : []
  const batchSpacingMinutes = useMemo(() => {
    const selectedRegions = new Set(bookingSelection.map(id => neighborhoodKey(getBookingPatient(id)?.bairro)).filter(Boolean))
    const sameNeighborhood = selectedRegions.size === 1 && bookingSelection.length > 1
    return getEffectiveVisitIntervalMinutes(clinicalSettings, sameNeighborhood)
  }, [bookingSelection, bookingCandidates, bookingPatientRecords, patients, clinicalSettings])
  const batchTimeSlots = useMemo(() => bookingSelection.map((_, index) => {
    const start = new Date(`${bookingDate}T${bookingTime}:00`)
    start.setMinutes(start.getMinutes() + index * batchSpacingMinutes)
    return { date: dayKey(start), time: start.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false }) }
  }), [bookingSelection, bookingDate, bookingTime, batchSpacingMinutes])

  function selectCalendarDate(value: string) {
    setSelectedDate(value)
    const date = new Date(`${value}T12:00:00`)
    if (!Number.isNaN(date.getTime())) setCalendarMonth(new Date(date.getFullYear(), date.getMonth(), 1))
  }

  function changeCalendarMonth(delta: number) {
    const nextMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + delta, 1)
    setCalendarMonth(nextMonth)
    const nextDate = dayKey(nextMonth)
    setSelectedDate(nextDate)
    setBookingDate(nextDate)
  }

  async function signIn(event: React.FormEvent) {
    event.preventDefault(); setLoginError(''); setLoginBusy(true)
    try {
      const result = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })
      setUser(result.user); setAuthenticated(true)
    } catch (e) { setLoginError(e instanceof Error ? e.message : 'Não foi possível entrar.') } finally { setLoginBusy(false) }
  }

  async function signOut() {
    try { await fetch('/api/auth/session', { method: 'DELETE' }) } catch { /* Continue cleaning the in-memory clinical context even if the session endpoint is unavailable. */ }
    finally {
      ++visitsRequestId.current; ++evolutionsRequestId.current; ++medicalProfileRequestId.current; ++carePlanRequestId.current
      currentPatientIdRef.current = null
      setAuthenticated(false); setPatientId(null); setSelectedPatientRecord(null); setPatientSearch(''); setPatientSearchResults([]); setPatients([])
      setBookingCandidates([]); setBookingPatientRecords({}); setVisits([]); setNotifications([]); setUser(null); setForm(blankForm); setFormDrafts({}); setEvolutions([]); setEvolutionsPatientId(null); setMedicalProfile(null); setMedicalProfilePatientId(null); setCarePlan(null); setCarePlanPatientId(null); setCarePlanVersions([]); setCarePlanDraft(blankCarePlan)
    }
  }

  function updatePatientForm(next: Form | ((current: Form) => Form)) {
    if (saving) return
    const updated = typeof next === 'function' ? next(form) : next
    draftDirtyRef.current = true
    setDraftOwnerName(null)
    setForm(updated)
    if (patientId !== null) {
      setFormDrafts(current => ({ ...current, [`${patientId}:${activeVisitId || 'paciente'}`]: updated }))
      writeLocalDraft(user?.id, patientId, updated, activeVisitId)
    }
  }

  function openMedicalRecord(codCli: number, evolutionId?: number | null) {
    if (view !== 'prontuario') {
      setRecordReturnView(view)
    }
    setRecordPatientId(codCli)
    setRecordEvolutionId(evolutionId ?? null)
    setView('prontuario')
    setNotice('')
    setError('')
    const qs = evolutionId ? `?prontuario=${codCli}&evolucao=${evolutionId}` : `?prontuario=${codCli}`
    window.history.replaceState(null, '', qs)
  }

  function selectPatient(id: number, visitId?: number, draftNurseId?: number) {
    const normalizedVisitId = visitId && visitId > 0 ? visitId : null
    const normalizedNurseId = draftNurseId && draftNurseId > 0 ? draftNurseId : null
    const cached = patientSearchResults.find(item => item.id === id) || patients.find(item => item.id === id)
    setSelectedPatientRecord(cached || null)
    currentPatientIdRef.current = id
    if (patientId !== id || activeVisitId !== normalizedVisitId || activeDraftNurseId !== normalizedNurseId) {
      ++evolutionsRequestId.current; ++medicalProfileRequestId.current; ++carePlanRequestId.current
      const cachedForm = formDrafts[`${id}:${normalizedVisitId || 'paciente'}`] || formDrafts[`${id}:paciente`]
      setForm(cachedForm || blankForm); setEvolutions([]); setEvolutionsPatientId(null); setMedicalProfile(null); setMedicalProfilePatientId(null); setCarePlan(null); setCarePlanPatientId(null); setCarePlanVersions([]); setCarePlanDraft(blankCarePlan)
    }
    setPatientId(id); setActiveVisitId(normalizedVisitId); setActiveDraftNurseId(normalizedNurseId); setPatientSearch(''); setActiveSuggestion(0); setView('pacientes'); setNotice(''); setError(''); window.history.replaceState(null, '', `?paciente=${id}`)
    if (!cached) {
      api(`/api/pacientes?data=${dayKey(new Date())}&limit=1&busca=${id}`)
        .then(result => {
          const found: Patient | undefined = (result.data || result.clientes || []).find((item: Patient) => item.id === id)
          if (!found || currentPatientIdRef.current !== id) return
          setSelectedPatientRecord(found)
          setPatients(previous => previous.some(item => item.id === id) ? previous : [...previous, found])
        })
        .catch(() => undefined)
    }
  }

  async function submitVisitRequest(ignorarIntervalo = false) {
    setError(''); setNotice(''); setBookingConflict(null)
    if (clinicalSettings.bloquearHorarioPassado && bookingDate < dayKey(new Date())) {
      setError('Não é possível agendar visitas em dias anteriores a hoje (bloqueio ativo nas configurações).')
      return
    }
    const localDate = new Date(`${bookingDate}T${bookingTime}:00`)
    if (clinicalSettings.bloquearHorarioPassado && localDate.getTime() <= Date.now()) {
      setError('Escolha um horário futuro para a visita (bloqueio ativo nas configurações).')
      return
    }
    try {
      if (bookingVisitId) {
        await api(`/api/atendimento-clinico/visitas/${bookingVisitId}`, {
          method: 'PATCH',
          body: JSON.stringify({ dataHora: localDate.toISOString(), ignorarIntervalo }),
        })
        const nextMonth = new Date(localDate.getFullYear(), localDate.getMonth(), 1)
        setCalendarMonth(nextMonth)
        setSelectedDate(dayKey(localDate))
        setNotice('Visita remarcada na agenda.')
      } else {
        const selectedPatients = bookingSelection
        if (!selectedPatients.length) { setError('Selecione ao menos um idoso para agendar.'); return }
        const selectedRegions = new Set(selectedPatients.map(id => neighborhoodKey(getBookingPatient(id)?.bairro)))
        if (clinicalSettings.exigirMesmoBairroLote && selectedPatients.length > 1 && selectedRegions.size !== 1) {
          setError('Agende em lote apenas idosos de um mesmo bairro (regra ativa nas configurações).')
          return
        }
        const batch = selectedPatients.map((id, index) => {
          const slot = batchTimeSlots[index]
          if (!slot) throw new Error('Não foi possível sugerir um horário para uma das visitas selecionadas.')
          const visitDate = new Date(`${slot.date}T${slot.time}:00`)
          if (slot.date !== bookingDate || (clinicalSettings.bloquearHorarioPassado && visitDate.getTime() <= Date.now())) {
            throw new Error(clinicalSettings.bloquearHorarioPassado
              ? 'Os horários sugeridos precisam permanecer no dia escolhido e no futuro. Ajuste o horário inicial ou reduza a seleção.'
              : 'Os horários sugeridos precisam permanecer no mesmo dia escolhido. Ajuste o horário inicial ou reduza a seleção.')
          }
          return { codCli: Number(id), dataHora: visitDate.toISOString() }
        })
        if (batch.length > 1) {
          await api('/api/atendimento-clinico/visitas/lote', {
            method: 'POST',
            body: JSON.stringify({ visitas: batch, enfermeiraCodUsu: isAdmin ? Number(bookingNurse) : undefined, ignorarIntervalo }),
          })
        } else {
          await api('/api/atendimento-clinico/visitas', {
            method: 'POST',
            body: JSON.stringify({ ...batch[0], enfermeiraCodUsu: isAdmin ? Number(bookingNurse) : undefined, ignorarIntervalo }),
          })
        }
        const nextMonth = new Date(localDate.getFullYear(), localDate.getMonth(), 1)
        setCalendarMonth(nextMonth)
        setSelectedDate(dayKey(localDate))
        setNotice(batch.length > 1
          ? `${batch.length} visitas incluídas na agenda${batchSpacingMinutes > 0 ? ` com intervalos de ${batchSpacingMinutes} minutos` : ''}.`
          : 'Visita incluída na agenda.')
      }
      setBookingOpen(false); setBookingConflict(null); setBookingPatient(''); setBookingPatients([]); clearBookingNeighborhood(); setBookingPatientSearch(''); setBookingNurse(''); setBookingVisitId(null)
      await loadVisits().catch(() => undefined)
      await loadNotifications().catch(() => undefined)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'CONFLITO_INTERVALO' && e.canConfirm) {
        setBookingConflict({ message: e.message, canConfirm: true })
        return
      }
      setError(e instanceof Error ? e.message : 'Não foi possível agendar a visita.')
    }
  }

  async function createVisit(event: React.FormEvent) {
    event.preventDefault()
    await submitVisitRequest(false)
  }

  function openReschedule(visit: Visit) {
    const date = new Date(visit.DataHora)
    const initialDate = clinicalSettings.bloquearHorarioPassado && date.getTime() <= Date.now() ? dayKey(new Date()) : dayKey(date)
    const defaultSlot = defaultBookingSlot(initialDate)
    clearBookingNeighborhood()
    setBookingConflict(null)
    setError('')
    setBookingVisitId(visit.VisitaId)
    setBookingPatient(String(visit.CodCli))
    setBookingPatientRecords(previous => ({ ...previous, [String(visit.CodCli)]: { id: visit.CodCli, nome: visit.NomePaciente, bairro: visit.Bairro } }))
    setBookingPatients([])
    setBookingPatientSearch('')
    setBookingNurse(String(visit.EnfermeiraCodUsu || ''))
    setBookingDate(initialDate)
    setBookingTime(clinicalSettings.bloquearHorarioPassado && date.getTime() <= Date.now() ? defaultSlot.time : date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false }))
    setBookingOpen(true)
  }

  function toggleBookingPatient(id: string, neighborhood: string) {
    if (clinicalSettings.exigirMesmoBairroLote && bookingNeighborhood && neighborhood && neighborhoodKey(bookingNeighborhood) !== neighborhoodKey(neighborhood)) return
    const selected = bookingPatients.includes(id)
    const next = selected ? bookingPatients.filter(value => value !== id) : [...bookingPatients, id]
    setBookingPatients(next)
    const selectedRecord = bookingCandidates.find(item => String(item.id) === id)
    if (selectedRecord) setBookingPatientRecords(previous => ({ ...previous, [id]: selectedRecord }))
    setBookingPatient('')
    if (clinicalSettings.exigirMesmoBairroLote && neighborhood) {
      setBookingNeighborhood(neighborhood)
      setBookingNeighborhoodSearch(neighborhood)
    }
  }

  function chooseBookingNeighborhood(neighborhood: string) {
    setBookingNeighborhood(neighborhood)
    setBookingNeighborhoodSearch(neighborhood)
    setBookingNeighborhoodOpen(false)
    setActiveBookingNeighborhoodSuggestion(0)
    setBookingPatientSearch('')
    setBookingPatients([])
    setBookingCandidates([])
    setBookingPatient('')
  }

  function clearBookingNeighborhood() {
    setBookingNeighborhood('')
    setBookingNeighborhoodSearch('')
    setBookingNeighborhoodOpen(false)
    setActiveBookingNeighborhoodSuggestion(0)
    setBookingPatientSearch('')
    setBookingPatients([])
    setBookingCandidates([])
    setBookingPatient('')
  }

  function handleBookingNeighborhoodKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') { setBookingNeighborhoodOpen(false); return }
    if (!bookingNeighborhoodSuggestions.length) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveBookingNeighborhoodSuggestion(current => Math.min(current + 1, bookingNeighborhoodSuggestions.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveBookingNeighborhoodSuggestion(current => Math.max(current - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const option = bookingNeighborhoodSuggestions[activeBookingNeighborhoodSuggestion]
      if (option) chooseBookingNeighborhood(option.neighborhood)
    }
  }

  async function moveVisit(visitId: number, targetDate: string, ignorarIntervalo = false) {
    const visit = visits.find(item => item.VisitaId === visitId)
    if (!visit || !['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO', 'NAO_REALIZADA'].includes(visit.Status)) return
    const original = new Date(visit.DataHora)
    const time = original.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
    const destination = new Date(`${targetDate}T${time}:00`)
    if (clinicalSettings.bloquearHorarioPassado && destination.getTime() <= Date.now()) {
      setError('Esse horário já passou. Escolha outro dia ou use “Remarcar” para alterar também o horário.')
      return
    }
    try {
      await api(`/api/atendimento-clinico/visitas/${visitId}`, {
        method: 'PATCH',
        body: JSON.stringify({ dataHora: destination.toISOString(), ignorarIntervalo }),
      })
      const nextMonth = new Date(destination.getFullYear(), destination.getMonth(), 1)
      const monthChanged = nextMonth.getMonth() !== calendarMonth.getMonth() || nextMonth.getFullYear() !== calendarMonth.getFullYear()
      setCalendarMonth(nextMonth); setSelectedDate(targetDate); setError(''); setNotice(`Visita de ${visit.NomePaciente || `idoso #${visit.CodCli}`} remarcada para ${destination.toLocaleDateString('pt-BR')} às ${time}.`)
      if (!monthChanged) await loadVisits()
      await loadNotifications().catch(() => undefined)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'CONFLITO_INTERVALO' && e.canConfirm && !ignorarIntervalo) {
        if (window.confirm(`${e.message}\n\nDeseja confirmar a remarcação mesmo assim?`)) {
          await moveVisit(visitId, targetDate, true)
        }
        return
      }
      setError(e instanceof Error ? e.message : 'Não foi possível remarcar a visita.')
    }
  }

  function openNewBooking(date = selectedDate, preferredTime?: string) {
    setBookingVisitId(null)
    setBookingConflict(null)
    setError('')
    setBookingPatient('')
    setBookingPatients([])
    setBookingCandidates([])
    setBookingPatientRecords({})
    clearBookingNeighborhood()
    setBookingPatientSearch('')
    setBookingNurse('')
    const requestedDate = clinicalSettings.bloquearHorarioPassado && date < dayKey(new Date()) ? dayKey(new Date()) : date
    const slot = defaultBookingSlot(requestedDate)
    const nextMonth = new Date(`${slot.date}T12:00:00`)
    setCalendarMonth(new Date(nextMonth.getFullYear(), nextMonth.getMonth(), 1))
    setSelectedDate(slot.date)
    setBookingDate(slot.date)
    const chosenTime = preferredTime && (!clinicalSettings.bloquearHorarioPassado || slot.date > dayKey(new Date()) || preferredTime >= currentLocalTime()) ? preferredTime : slot.time
    setBookingTime(chosenTime)
    setBookingOpen(true)
  }

  function currentLocalTime() {
    return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())
  }

  function defaultBookingSlot(date: string) {
    if (date !== dayKey(new Date())) return { date, time: '09:00' }
    const timeParts = currentLocalTime().split(':')
    const hours = Number(timeParts[0] || 0)
    const minutes = Number(timeParts[1] || 0)
    const next = new Date()
    next.setHours(hours, minutes + 15, 0, 0)
    next.setMinutes(Math.ceil(next.getMinutes() / 15) * 15)
    if (dayKey(next) !== date) { next.setDate(next.getDate() + 1); next.setHours(9, 0, 0, 0); return { date: dayKey(next), time: '09:00' } }
    return { date, time: `${String(next.getHours()).padStart(2, '0')}:${String(next.getMinutes()).padStart(2, '0')}` }
  }

  function changeBookingDate(date: string) {
    if (!date) return
    setBookingConflict(null)
    const today = dayKey(new Date())
    if (clinicalSettings.bloquearHorarioPassado && date < today) {
      setError('Não é possível agendar visitas em dias anteriores a hoje (bloqueio ativo nas configurações).')
      const slot = defaultBookingSlot(today)
      setBookingDate(slot.date)
      setBookingTime(slot.time)
      return
    }
    const chosenDate = clinicalSettings.bloquearHorarioPassado && date === today && bookingTime < currentLocalTime()
      ? defaultBookingSlot(date)
      : { date, time: bookingTime }
    if (chosenDate.date !== bookingDate && clinicalSettings.exigirEscalaAtiva) {
      setBookingPatients([])
      setBookingPatient('')
      clearBookingNeighborhood()
    }
    setBookingDate(chosenDate.date)
    setBookingTime(chosenDate.time)
  }

  useEffect(() => {
    if (!authenticated || view !== 'agenda') return
    const interval = window.setInterval(() => {
      if (document.hidden) return
      void loadVisits(true).catch(() => undefined)
      void loadNotifications().catch(() => undefined)
    }, 30_000)
    return () => window.clearInterval(interval)
  }, [authenticated, view, loadVisits, loadNotifications])

  function openNotification(item: ClinicalNotification) {
    setNotificationsOpen(false)
    if (item.type === 'incident') {
      setView('intercorrencias')
      return
    }
    if (item.type === 'overdue' || item.type === 'client_request' || item.overdueVisit) {
      const date = new Date(`${item.date}T12:00:00`)
      setCalendarMonth(new Date(date.getFullYear(), date.getMonth(), 1))
      setSelectedDate(item.date)
      setView('agenda')
      return
    }
    if (['evolution', 'careplan', 'draft', 'scale'].includes(item.type)) {
      selectPatient(item.patientId, item.visitId > 0 ? item.visitId : undefined, item.type === 'draft' ? item.nurseId : undefined)
      return
    }
    const date = new Date(`${item.date}T12:00:00`)
    setCalendarMonth(new Date(date.getFullYear(), date.getMonth(), 1))
    setSelectedDate(item.date)
    setView('agenda')
  }

  async function updateVisit(id: number, status: string, motivo?: string) {
    try {
      await api(`/api/atendimento-clinico/visitas/${id}`, { method: 'PATCH', body: JSON.stringify({ status, motivo: motivo?.trim() || undefined }) })
      await loadVisits()
      await loadNotifications()
      setNotice(`Visita ${statusLabels[status]?.toLocaleLowerCase('pt-BR') || 'atualizada'}.`)
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível atualizar a visita.') }
  }

  function openRegularizeModal(visit: Visit, status: 'NAO_REALIZADA' | 'CANCELADA') {
    setRegularizeModal({ visit, status })
    setRegularizeMotivo('')
    setError('')
  }

  async function dispatchWhatsAppInvite(visit: Visit, phoneWaOverride?: string) {
    const phoneWa = phoneWaOverride || visit.TelefoneWhatsApp
    if (!phoneWa) {
      setPhoneModal({
        visit,
        step: 'ask',
        target: visit.ResponsavelCodCli ? 'responsavel' : 'paciente',
        value: '',
        saving: false,
      })
      return
    }

    const origin = window.location.origin
    if (visit.TokenConfirmacao) {
      const url = buildWhatsAppInviteUrl({
        phoneWa,
        responsibleName: visit.ResponsavelNome,
        patientName: visit.NomePaciente,
        dataHora: visit.DataHora,
        nurseName: visit.Enfermeira,
        confirmUrl: `${origin}/confirmar/${visit.TokenConfirmacao}`,
        template: clinicalSettings.mensagemConviteWhatsapp,
      })
      window.open(url, '_blank', 'noopener,noreferrer')
      api(`/api/atendimento-clinico/visitas/${visit.VisitaId}`, {
        method: 'PATCH',
        body: JSON.stringify({ acao: 'convite_whatsapp' }),
      })
        .then(() => loadVisits(true))
        .catch(() => undefined)
      return
    }

    try {
      const res = await api(`/api/atendimento-clinico/visitas/${visit.VisitaId}`, {
        method: 'PATCH',
        body: JSON.stringify({ acao: 'convite_whatsapp' }),
      })
      const token = String(res.token || '')
      if (!token) throw new Error('Não foi possível gerar o link de confirmação.')
      const url = buildWhatsAppInviteUrl({
        phoneWa,
        responsibleName: visit.ResponsavelNome,
        patientName: visit.NomePaciente,
        dataHora: visit.DataHora,
        nurseName: visit.Enfermeira,
        confirmUrl: `${origin}/confirmar/${token}`,
        template: clinicalSettings.mensagemConviteWhatsapp,
      })
      window.open(url, '_blank', 'noopener,noreferrer')
      await loadVisits(true).catch(() => undefined)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível preparar a mensagem de WhatsApp.')
    }
  }

  async function saveMissingPhoneAndOpenWhatsApp(event: React.FormEvent) {
    event.preventDefault()
    if (!phoneModal) return
    const formatted = formatPhoneForClientesDb(phoneModal.value)
    if (!formatted) {
      setError('Informe um telefone válido com DDD (10 ou 11 dígitos, ex.: 71 99999-9999).')
      return
    }
    const targetCodCli = phoneModal.target === 'responsavel' && phoneModal.visit.ResponsavelCodCli
      ? phoneModal.visit.ResponsavelCodCli
      : phoneModal.visit.CodCli
    setPhoneModal(current => current ? { ...current, saving: true } : null)
    setError('')
    try {
      const saved = await api(`/api/pacientes/${targetCodCli}/telefone`, {
        method: 'PATCH',
        body: JSON.stringify({ telefone: phoneModal.value }),
      })
      const visitTarget = phoneModal.visit
      setPhoneModal(null)
      setNotice(`Telefone ${saved.telefoneExibicao || formatted} salvo no cadastro.`)
      await loadVisits(true).catch(() => undefined)
      await dispatchWhatsAppInvite(visitTarget, saved.telefoneWhatsApp)
    } catch (e) {
      setPhoneModal(current => current ? { ...current, saving: false } : null)
      setError(e instanceof Error ? e.message : 'Não foi possível salvar o telefone no cadastro.')
    }
  }

  async function completeVisit(visit: Visit) {
    setError(''); setNotice('')
    try {
      const response = await fetch(`/api/atendimento-clinico/visitas/${visit.VisitaId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'concluir' }),
        cache: 'no-store',
      })
      const result = await response.json().catch(() => ({}))
      if (response.status === 409 && result.requerEvolucao) {
        if (window.confirm('Ainda não há evolução clínica salva para este paciente nesta data.\n\nDeseja abrir a ficha do paciente para registrar a evolução e concluir a visita?')) {
          selectPatient(visit.CodCli, isVisitOverdue(visit.Status, visit.DataHora, clockNow) ? undefined : visit.VisitaId)
        }
        return
      }
      if (!response.ok) throw new Error(result.mensagem || 'Não foi possível concluir a visita.')
      await loadVisits()
      await loadNotifications().catch(() => undefined)
      setNotice(result.mensagem || 'Visita confirmada como realizada e vinculada ao histórico clínico.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível confirmar a realização da visita.')
    }
  }

  async function submitRegularization(event: React.FormEvent) {
    event.preventDefault()
    if (!regularizeModal) return
    setRegularizing(true)
    try {
      await updateVisit(regularizeModal.visit.VisitaId, regularizeModal.status, regularizeMotivo)
      setRegularizeModal(null)
      setRegularizeMotivo('')
    } finally {
      setRegularizing(false)
    }
  }

  async function deleteVisit(visit: Visit) {
    const motivo = window.prompt(`Motivo da exclusão da visita de ${visit.NomePaciente || `Idoso #${visit.CodCli}`} (opcional — o registro ficará arquivado na auditoria):`, '')
    if (motivo === null) return
    setError(''); setNotice('')
    try {
      await api(`/api/atendimento-clinico/visitas/${visit.VisitaId}`, { method: 'DELETE', body: JSON.stringify({ motivo: motivo.trim() || undefined }) })
      await loadVisits()
      await loadNotifications().catch(() => undefined)
      setNotice('Visita excluída com registro preservado na auditoria.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível excluir a visita.') }
  }

  async function deleteEvolution(evolucaoId: number) {
    if (!patient) return
    const motivo = window.prompt('Motivo da exclusão desta evolução clínica (opcional — o registro ficará preservado na auditoria):', '')
    if (motivo === null) return
    setError(''); setNotice('')
    try {
      await api(`/api/atendimento-clinico/pacientes/${patient.id}/evolucoes/${evolucaoId}`, { method: 'DELETE', body: JSON.stringify({ motivo: motivo.trim() || undefined }) })
      await loadEvolutions(patient.id)
      await loadVisits().catch(() => undefined)
      setNotice('Evolução clínica arquivada na auditoria.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível excluir a evolução.') }
  }

  async function startVisit(id: number) {
    try {
      const visit = visits.find(item => item.VisitaId === id)
      await api(`/api/atendimento-clinico/visitas/${id}`, { method: 'PATCH', body: JSON.stringify({ acao: 'iniciar' }) })
      if (visit) {
        selectPatient(visit.CodCli, visit.VisitaId)
        setNotice('Atendimento iniciado. Registre a evolução do paciente.')
      } else setNotice('Atendimento iniciado.')
      void loadVisits().catch(e => setError(e instanceof Error ? e.message : 'Não foi possível atualizar a agenda.'))
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível iniciar o atendimento.') }
  }

  async function saveEvolution(event: React.FormEvent, visitId?: number) {
    event.preventDefault(); if (!patient) return
    const hasContent = Object.values(form).some(value => Array.isArray(value) ? value.length > 0 : value !== '' && value !== 0)
    if (!hasContent) {
      setError('Preencha ao menos um campo clínico antes de salvar a evolução.')
      return
    }
    setSaving(true); setError(''); setNotice('')
    try {
      const savedRes = await api(`/api/atendimento-clinico/pacientes/${patient.id}/evolucoes`, { method: 'POST', body: JSON.stringify({ ...form, visitaId: visitId ?? null }) })
      const resolvedVisitId = visitId || (savedRes?.evolucao?.VisitaId ? Number(savedRes.evolucao.VisitaId) : null)
      const relatedVisit = (resolvedVisitId ? visits.find(item => item.VisitaId === resolvedVisitId) : null)
        || visits.find(item => item.CodCli === patient.id && item.TelefoneWhatsApp)
        || null
      const fallbackPhone = !relatedVisit?.TelefoneWhatsApp
        ? pickBestVisitPhone({ codCli: patient.id, cliTel: patient.telefone, cliTel2: patient.celular })
        : null
      const summaryPhoneWa = relatedVisit?.TelefoneWhatsApp || fallbackPhone?.phoneWa || null
      const summaryPhoneDisplay = relatedVisit?.TelefoneExibicao || fallbackPhone?.phoneDisplay || null
      const recipientName = relatedVisit?.ResponsavelNome || patientScale?.contratante || patient.responsavel_nome || patient.nome || patient.razao || null

      const details = [
        form.pa && `PA ${form.pa} mmHg`, form.spo2 && `SpO₂ ${form.spo2}%`, form.fc && `FC ${form.fc} bpm`,
        form.temperatura && `Temperatura ${form.temperatura} °C`, form.fr && `FR ${form.fr} irpm`, form.hgt && `HGT ${form.hgt}`,
      ].filter(Boolean)
      const assessment = [form.consciencia, form.condicaoGeral && `Condição geral: ${form.condicaoGeral}`, form.observacoes].filter(Boolean)
      const care = [form.lpp === 'Sim' && `LPP registrada${form.localizacaoLpp ? ` em ${form.localizacaoLpp}` : ''}${form.grauLpp ? ` (${form.grauLpp})` : ''}`, ...form.curativos, form.lesoes].filter(Boolean)
      const greeting = patientScale?.contratante || patient.responsavel_nome
      const summary = [
        greeting ? `Olá, ${greeting}!` : 'Olá!',
        `A enfermeira ${user?.nome || 'da equipe Cuida e Amor'} concluiu a visita de hoje de ${patient.nome || patient.razao || `idoso #${patient.id}`}.`,
        details.length ? `🩺 Sinais registrados: ${details.join('; ')}.` : '',
        assessment.length ? `📋 Avaliação registrada: ${assessment.join('; ')}.` : '',
        care.length ? `🩹 Cuidados registrados: ${care.join('; ')}.` : '',
        'Atenciosamente, Equipe Cuida e Amor',
      ].filter(Boolean).join('\n\n')
      setCompletedSummary({
        text: summary,
        phoneWa: summaryPhoneWa,
        phoneDisplay: summaryPhoneDisplay,
        recipientName,
      })
      setSummaryCopied(false)

      const savedKey = `${patient.id}:${visitId || 'paciente'}`
      savedDraftKeys.current.delete(savedKey)
      savedDraftKeys.current.delete(`${patient.id}:paciente`)
      draftDirtyRef.current = false
      setDraftOwnerName(null)
      clearLocalDraft(user?.id, patient.id)
      setFormDrafts(current => { const next = { ...current }; delete next[savedKey]; delete next[`${patient.id}:paciente`]; return next })
      if (currentPatientIdRef.current === patient.id) { setForm(blankForm); setActiveVisitId(null); setActiveDraftNurseId(null) }
      await loadEvolutions(patient.id); await loadVisits(); await loadNotifications().catch(() => undefined); setNotice('Evolução salva no prontuário.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar a evolução.') } finally { setSaving(false) }
  }

  async function saveCarePlan(event: React.FormEvent) {
    event.preventDefault(); if (!patient) return
    setSavingCarePlan(true); setError(''); setNotice('')
    try {
      const result = await api(`/api/atendimento-clinico/pacientes/${patient.id}/plano`, { method: 'POST', body: JSON.stringify({ objetivos: carePlanDraft.Objetivos, cuidados: carePlanDraft.Cuidados, riscos: carePlanDraft.Riscos, contatos: carePlanDraft.Contatos, rotinaChecklist: carePlanDraft.RotinaChecklist || {}, revisarEm: carePlanDraft.RevisarEm || null }) })
      setCarePlan(result.plano || null)
      setCarePlanPatientId(patient.id)
      setCarePlanVersions(current => [result.plano, ...current].filter(Boolean).slice(0, 10))
      setNotice('Nova versão do plano de cuidado salva.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar o plano de cuidado.') } finally { setSavingCarePlan(false) }
  }

  function toggleList(field: 'pele' | 'curativos', value: string) {
    updatePatientForm(prev => ({ ...prev, [field]: prev[field].includes(value) ? prev[field].filter(item => item !== value) : [...prev[field], value] }))
  }

  function handlePatientSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && filteredPatients.length) {
      event.preventDefault()
      setActiveSuggestion(index => Math.min(index + 1, filteredPatients.length - 1))
    } else if (event.key === 'ArrowUp' && filteredPatients.length) {
      event.preventDefault()
      setActiveSuggestion(index => Math.max(index - 1, 0))
    } else if (event.key === 'Enter' && patientSearch.trim() && filteredPatients.length) {
      event.preventDefault()
      selectPatient(filteredPatients[activeSuggestion]?.id ?? filteredPatients[0]!.id)
    } else if (event.key === 'Escape') {
      setPatientSearch('')
      setActiveSuggestion(0)
    }
  }

  async function copyCompletedSummary() {
    if (!completedSummary) return
    try {
      await navigator.clipboard.writeText(completedSummary.text)
      setSummaryCopied(true)
    } catch {
      setError('Não foi possível copiar o resumo. Selecione o texto e copie manualmente.')
    }
  }

  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search)
      const rec = Number(params.get('prontuario'))
      const pat = Number(params.get('paciente'))
      if (rec > 0) {
        setRecordPatientId(rec)
        setRecordEvolutionId(Number(params.get('evolucao')) > 0 ? Number(params.get('evolucao')) : null)
        setView('prontuario')
      } else if (pat > 0) {
        setPatientId(pat)
        setView('pacientes')
      } else {
        setView('agenda')
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (phoneModal) setPhoneModal(null)
      else if (regularizeModal) setRegularizeModal(null)
      else if (completedSummary) setCompletedSummary(null)
      else if (bookingOpen) { setBookingOpen(false); setBookingVisitId(null) }
      else if (notificationsOpen) setNotificationsOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [phoneModal, regularizeModal, completedSummary, bookingOpen, notificationsOpen])

  if (authenticated === null) return <main className="loading"><span className="spinner" />Conectando ao Cuida e Amor…</main>
  if (!authenticated) return <main className="login-shell"><section className="login-art"><div className="brand-lockup login-art-brand"><div className="login-art-logo-card"><img src="/logo01.svg" alt="Cuida e Amor" className="login-art-logo-img" /></div><div><strong>Cuida e Amor</strong><span>cuidado que conecta</span></div></div><div className="art-copy"><span className="eyebrow light">ATENDIMENTO CLÍNICO</span><h1>Um cuidado melhor começa com uma boa informação.</h1><p>Agenda, contexto do paciente e evolução clínica em um só lugar.</p></div><div className="art-foot">Cuidado com presença. Informação com propósito.</div><div className="art-orb orb-one" /><div className="art-orb orb-two" /></section><section className="login-panel"><form onSubmit={signIn} className="login-card"><div className="login-card-logo-wrap"><img src="/logo01.svg" alt="Cuida e Amor" className="login-card-logo-img" /></div><span className="eyebrow">ÁREA DA ENFERMAGEM</span><h2>Bem-vinda de volta</h2><p className="muted">Entre com seu acesso do sistema Cuida e Amor.</p>{loginError && <div className="alert error">{loginError}</div>}<label className="field-label" htmlFor="email">E-mail ou usuário</label><input id="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder="seu.usuario@cuidaeamor.com.br" required /><label className="field-label" htmlFor="password">Senha</label><input id="password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Digite sua senha" required /><button className="primary wide" disabled={loginBusy}>{loginBusy ? 'Entrando…' : 'Entrar no atendimento'}<ChevronRight size={18} /></button><div className="secure-note"><ShieldCheck size={15} /> Acesso seguro vinculado ao seu usuário Cuida e Amor</div></form><div className="login-help">Precisa de ajuda? Fale com a administração.</div></section></main>

  return <main className="app-shell">
    <aside className="sidebar"><a className="brand-lockup sidebar-brand" href="#agenda" onClick={event => { event.preventDefault(); setView('agenda') }}><div className="sidebar-logo-badge"><img src="/logo01.svg" alt="Cuida e Amor" className="sidebar-logo-img" /></div><div><strong>Cuida e Amor</strong><span>ATENDIMENTO CLÍNICO</span></div></a><div className="side-section-label">ESPAÇO DE TRABALHO</div><nav className="main-nav">{navigation.map(item => { const count = item.key === 'agenda' ? dayVisits.filter(v => v.Status !== 'CANCELADA').length : item.key === 'pendencias' ? notifications.length : 0; return <button key={item.key} className={`nav-item ${view === item.key ? 'active' : ''}`} onClick={() => { setView(item.key as 'agenda' | 'pacientes' | 'pendencias' | 'intercorrencias' | 'relatorios' | 'acessos' | 'configuracoes'); setNotice(''); setError('') }} title={item.label}><span className="nav-icon-box"><item.icon size={19} strokeWidth={1.9} />{count > 0 && <span className="nav-badge-mobile">{count > 99 ? '99+' : count}</span>}</span><span className="nav-label">{item.label}</span>{count > 0 && <span className="nav-count nav-count-desktop">{count}</span>}</button> })}</nav><div className="sidebar-note"><div className="note-icon"><Activity size={17} /></div><div><strong>Registre cada cuidado</strong><span>O histórico do paciente fica reunido em sua ficha.</span></div></div><div className="side-user"><div className="avatar user-avatar">{initials(user?.nome || 'EN')}</div><div className="side-user-copy"><strong>{user?.nome || 'Equipe clínica'}</strong><span>{isAdmin ? 'Acesso administrativo' : 'Equipe de enfermagem'}</span></div><button className="icon-button signout" title="Sair" onClick={signOut}><LogOut size={17} /></button></div></aside>
    <section className="workspace"><header className="topbar flex min-w-0"><div className="breadcrumbs min-w-0 flex-1 overflow-hidden"><img src="/logo01.svg" alt="Cuida e Amor" className="topbar-logo-img inline-block" /><span className="hidden sm:inline">Cuida e Amor</span><ChevronRight className="hidden sm:block" size={14} /><strong className="truncate">{view === 'agenda' ? 'Agenda clínica' : view === 'prontuario' ? 'Prontuário clínico' : view === 'relatorios' ? 'Relatórios clínicos' : view === 'acessos' ? 'Acessos' : view === 'configuracoes' ? 'Configurações' : view === 'pendencias' ? 'Pendências' : view === 'intercorrencias' ? 'Intercorrências' : 'Pacientes'}</strong>{patient && view === 'pacientes' && <><ChevronRight className="hidden sm:block" size={14} /><strong className="breadcrumb-patient hidden truncate sm:block">{patient.nome || patient.razao}</strong></>}</div><div className="top-actions shrink-0"><div className="today-chip"><span className="online-dot" /> Ambiente clínico</div><button className="icon-button theme-toggle" type="button" aria-pressed={theme === 'dark'} aria-label={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'} title={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'} onClick={() => setTheme(current => current === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button><div className="notification-anchor"><button className={`notification-trigger ${notificationsOpen ? 'active' : ''}`} aria-label={`${notifications.length} notificações`} aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen(!notificationsOpen)}><Bell size={18} />{notifications.length > 0 && <span className="notification-count">{notifications.length > 9 ? '9+' : notifications.length}</span>}</button>{notificationsOpen && <section className="notification-popover"><div className="notification-heading"><div><strong>Notificações</strong><span>{notifications.length ? `${notifications.length} pendência${notifications.length === 1 ? '' : 's'} para acompanhar` : 'Tudo em dia'}</span></div><button className="icon-button" onClick={() => setNotificationsOpen(false)} aria-label="Fechar notificações"><X size={16} /></button></div>{notifications.length ? <div className="notification-list">{notifications.map(item => <button className={`notification-item ${item.type}`} key={item.id} onClick={() => openNotification(item)}><span className="notification-mark">{item.type === 'overdue' ? <AlertTriangle size={16} /> : item.type === 'client_request' ? <BellRing size={16} /> : item.type === 'evolution' || item.type === 'draft' ? <Activity size={16} /> : item.type === 'careplan' ? <ClipboardList size={16} /> : item.type === 'incident' ? <ShieldAlert size={16} /> : item.type === 'scale' ? <AlertTriangle size={16} /> : item.type === 'confirmation' ? <Clock3 size={16} /> : <CalendarDays size={16} />}</span><span className="notification-copy"><strong>{item.title}</strong><span>{item.patientName}{isAdmin ? ` · ${item.nurseName}` : ''}</span><small>{item.detail}</small><small>{new Date(item.dataHora).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></span><ChevronRight size={16} /></button>)}</div> : <div className="notification-empty"><Check size={17} />Nenhuma pendência por enquanto.</div>}</section>}</div><div className="avatar top-avatar max-[480px]:hidden">{initials(user?.nome || 'EN')}</div><button className="icon-button signout md:hidden" type="button" title="Sair" aria-label="Sair" onClick={signOut}><LogOut size={17} /></button></div></header>
      <div className="content-area">
        {!isOnline && <div className="connection-banner" role="status"><WifiOff size={18} /><div><strong>Sem conexão com a internet</strong><span>Seu rascunho de evolução continua salvo neste aparelho e será sincronizado automaticamente quando a conexão voltar.</span></div></div>}
        {(notice || error) && <div className={`toast ${error ? 'toast-error' : ''}`} role={error ? 'alert' : 'status'}>{error ? <X size={16} /> : <Check size={16} />}{error || notice}<button onClick={() => { setNotice(''); setError('') }} aria-label="Fechar"><X size={15} /></button></div>}
        {view === 'agenda' && <div className="agenda-editorial">
          <div className="page-heading agenda-hero-heading">
            <div>
              <span className="eyebrow">ROTINA DE CUIDADO · {prettyDate(new Date(`${selectedDate}T12:00:00`))}</span>
              <h1>Agenda clínica</h1>
              <p>{visitsLoading ? 'Atualizando agenda…' : visitsError ? 'Agenda indisponível' : `${dayVisits.length} ${dayVisits.length === 1 ? 'visita programada' : 'visitas programadas'} para este dia.`}</p>
            </div>
            <div className="agenda-hero-actions">
              <div className="date-picker-wrap">
                <button className="icon-button date-arrow" onClick={() => { const d = new Date(`${selectedDate}T12:00:00`); d.setDate(d.getDate() - 1); selectCalendarDate(dayKey(d)) }} aria-label="Dia anterior"><ChevronLeft size={16} /></button>
                <input type="date" value={selectedDate} onChange={e => selectCalendarDate(e.target.value)} aria-label="Selecionar dia" />
                <button className="icon-button date-arrow" onClick={() => { const d = new Date(`${selectedDate}T12:00:00`); d.setDate(d.getDate() + 1); selectCalendarDate(dayKey(d)) }} aria-label="Próximo dia"><ChevronRight size={16} /></button>
              </div>
              {dayRouteUrl(dayVisits) ? <a className="secondary" href={dayRouteUrl(dayVisits)} target="_blank" rel="noreferrer"><Route size={16} />Rota do dia</a> : <button className="secondary route-disabled" type="button" disabled title="Adicione endereços às visitas para montar uma rota"><Route size={16} />Rota do dia</button>}
              <button className="primary" onClick={() => openNewBooking()}><Plus size={17} />Agendar visita</button>
            </div>
          </div>

          {nextVisit && <section className="next-visit-card panel"><div className="next-visit-icon"><Clock3 size={20} /></div><div className="next-visit-copy"><span className="eyebrow">PRÓXIMA VISITA DE HOJE</span><strong>{nextVisit.NomePaciente || `Idoso #${nextVisit.CodCli}`}</strong><span>{new Date(nextVisit.DataHora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · {nextVisit.Bairro || 'Bairro não informado'} · {nextVisit.Status === 'EM_ATENDIMENTO' ? 'Em atendimento' : `em ${Math.max(0, Math.ceil((new Date(nextVisit.DataHora).getTime() - clockNow.getTime()) / 60_000))} min`}</span></div><div className="next-visit-actions">{nextVisit.Status === 'CONFIRMADA' && <button className="primary small" onClick={() => startVisit(nextVisit.VisitaId)}>Iniciar atendimento</button>}{nextVisit.Status === 'PENDENTE' && <button className="secondary small" onClick={() => updateVisit(nextVisit.VisitaId, 'CONFIRMADA')}>Confirmar visita</button>}{nextVisit.Status === 'EM_ATENDIMENTO' && <button className="primary small" onClick={() => selectPatient(nextVisit.CodCli, nextVisit.VisitaId)}>Abrir atendimento</button>}</div></section>}

          <div className={`agenda-split ${calendarView !== 'month' ? 'is-wide' : ''}`}>
            <div className="agenda-calendar-col">
              <VisitCalendar
                month={calendarMonth}
                selectedDate={selectedDate}
                viewMode={calendarView}
                onChangeViewMode={setCalendarView}
                visits={visitsLoading || visitsError ? [] : visibleVisits}
                now={clockNow}
                isAdmin={isAdmin}
                canDelete={canDeleteRecords}
                filterValue={neighborhoodFilter}
                filterOptions={regionOptions}
                onFilterChange={setNeighborhoodFilter}
                nurseFilterOptions={nurses}
                nurseFilterValue={nurseFilter}
                onNurseFilterChange={setNurseFilter}
                loading={visitsLoading}
                loadError={visitsError}
                onRetry={() => loadVisits().catch(e => setError(e instanceof Error ? e.message : 'Não foi possível atualizar a agenda.'))}
                onSelectDate={selectCalendarDate}
                onChangeMonth={changeCalendarMonth}
                onMoveVisit={moveVisit}
                onAddVisit={openNewBooking}
                onOpenPatient={selectPatient}
                onConfirmVisit={id => void updateVisit(id, 'CONFIRMADA')}
                onStartVisit={id => void startVisit(id)}
                onRescheduleVisit={openReschedule}
                onRegularizeVisit={openRegularizeModal}
                onCompleteVisit={visit => void completeVisit(visit)}
                onWhatsAppVisit={visit => void dispatchWhatsAppInvite(visit)}
                onOpenMedicalRecord={openMedicalRecord}
                onDeleteVisit={visit => void deleteVisit(visit)}
              />
            </div>
            {(calendarView === 'month' || calendarView === 'week') && (
              <div className="agenda-primary-col">
                <div className="agenda-kpi-bar">
                  <div className="agenda-kpi-item"><span className="kpi-dot kpi-neutral" /><div><small>No dia</small><strong>{dayVisits.filter(v => v.Status !== 'CANCELADA').length}</strong></div></div>
                  <div className="agenda-kpi-item"><span className="kpi-dot kpi-teal" /><div><small>Confirmadas</small><strong>{dayVisits.filter(v => ['CONFIRMADA', 'EM_ATENDIMENTO'].includes(v.Status) && !isVisitOverdue(v.Status, v.DataHora, clockNow)).length}</strong></div></div>
                  <div className={`agenda-kpi-item ${dayVisits.some(v => isVisitMissedOrOverdue(v.Status, v.DataHora, clockNow)) ? 'is-alert' : ''}`}><span className={`kpi-dot ${dayVisits.some(v => isVisitMissedOrOverdue(v.Status, v.DataHora, clockNow)) ? 'kpi-danger' : 'kpi-amber'}`} /><div><small>{dayVisits.some(v => isVisitMissedOrOverdue(v.Status, v.DataHora, clockNow)) ? 'Não real. / Atraso' : 'Aguardando'}</small><strong>{dayVisits.some(v => isVisitMissedOrOverdue(v.Status, v.DataHora, clockNow)) ? dayVisits.filter(v => isVisitMissedOrOverdue(v.Status, v.DataHora, clockNow)).length : dayVisits.filter(v => v.Status === 'PENDENTE' && !isVisitOverdue(v.Status, v.DataHora, clockNow)).length}</strong></div></div>
                  <div className="agenda-kpi-item"><span className="kpi-dot kpi-brand" /><div><small>Realizadas</small><strong>{dayVisits.filter(v => v.Status === 'REALIZADA').length}</strong></div></div>
                </div>
                <section className="panel agenda-panel">
                  <div className="panel-heading agenda-day-heading">
                    <div className="agenda-day-heading-left">
                      <span className="agenda-day-icon" aria-hidden="true"><CalendarDays size={20} /></span>
                      <div>
                        <h2>Visitas do dia</h2>
                        <p>{prettyDate(new Date(`${selectedDate}T12:00:00`), { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' })}</p>
                      </div>
                    </div>
                    <button type="button" className="primary small" onClick={() => openNewBooking()}><Plus size={15} />Nova visita</button>
                  </div>
                  {visitsLoading ? (
                    <div className="empty-state"><span className="spinner" />Carregando visitas…</div>
                  ) : visitsError ? (
                    <div className="empty-state" role="alert"><div className="empty-icon"><WifiOff size={22} /></div><strong>Agenda indisponível</strong><span>{visitsError}</span><button className="text-action" onClick={() => loadVisits().catch(e => setError(e instanceof Error ? e.message : 'Não foi possível atualizar a agenda.'))}>Tentar novamente <ChevronRight size={15} /></button></div>
                  ) : dayVisits.length === 0 ? (
                    <div className="empty-state"><div className="empty-icon"><CalendarDays size={24} /></div><strong>Dia livre para cuidar</strong><span>Nenhuma visita agendada para esta data.</span><button className="text-action" onClick={() => openNewBooking()}>Agendar uma visita <ChevronRight size={15} /></button></div>
                  ) : (
                    <>
                      <div className="visit-card-list">
                        {dayVisits.map(visit => {
                          const address = addressQuery(visit.Endereco, visit.Bairro, visit.Cidade)
                          const overdue = isVisitOverdue(visit.Status, visit.DataHora, clockNow)
                          const eff = getEffectiveVisitStatus(visit.Status, visit.DataHora, clockNow)
                          const statusText = getVisitStatusLabel(visit.Status, visit.DataHora, clockNow)
                          const pillTone = eff === 'VENCIDA' ? 'overdue' : eff === 'NAO_REALIZADA' ? 'missed' : visit.Status.toLowerCase()
                          const canMarkDone = ['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO'].includes(visit.Status)
                          const canSendWhatsApp = !overdue && ['PENDENTE', 'CONFIRMADA'].includes(visit.Status)
                          return (
                            <article className={`visit-card visit-card-v2 ${overdue ? 'is-overdue' : ''} tone-${pillTone}`} key={visit.VisitaId}>
                              <div className={`visit-time-rail ${overdue ? 'is-overdue' : ''} tone-${pillTone}`}>
                                <Clock3 size={17} />
                                <strong>{new Date(visit.DataHora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</strong>
                              </div>

                              <div className="visit-card-body">
                                <div className="visit-card-top">
                                  <button type="button" className="visit-patient-btn" onClick={() => visit.Status === 'REALIZADA' ? openMedicalRecord(visit.CodCli, visit.EvolucaoNoDiaId) : selectPatient(visit.CodCli, ['CONFIRMADA', 'EM_ATENDIMENTO'].includes(visit.Status) && !overdue ? visit.VisitaId : undefined)}>
                                    <span>{visit.NomePaciente || `Paciente ${visit.CodCli}`}</span>
                                    <ChevronRight size={15} />
                                  </button>
                                  <span className={`status-pill ${pillTone}`}>{statusText}</span>
                                </div>

                                <div className="visit-card-meta-row">
                                  <div className="visit-card-meta">
                                    <span className="neighborhood-badge">{neighborhoodLabel(visit.Bairro)}</span>
                                    <span className="visit-meta-item">#{visit.CodCli}</span>
                                    {isAdmin && visit.Enfermeira && <span className="visit-meta-item"><UserRound size={12} />{visit.Enfermeira}</span>}
                                    {visit.IniciadoEm && visit.FinalizadoEm && (() => {
                                      const mins = Math.round((new Date(visit.FinalizadoEm).getTime() - new Date(visit.IniciadoEm).getTime()) / 60_000)
                                      return mins > 0 ? <span className="visit-meta-item"><Clock3 size={12} />{mins} min</span> : null
                                    })()}
                                    {visit.RespostaCliente === 'CONFIRMADA' && visit.Status === 'CONFIRMADA' && <span className="client-reply-pill is-confirmed"><Check size={11} />Confirmada pelo cliente</span>}
                                    {visit.RespostaCliente === 'SOLICITOU_ALTERACAO' && visit.Status === 'CONFIRMADA' && <span className="client-reply-pill is-warning"><AlertTriangle size={11} />Cliente pediu alteração</span>}
                                    {visit.RespostaCliente === 'REJEITADA' && visit.Status === 'CANCELADA' && <span className="client-reply-pill is-rejected"><X size={11} />Recusada pelo cliente</span>}
                                    {visit.EvolucaoNoDiaId && visit.Status !== 'REALIZADA' && <button type="button" className="client-reply-pill is-saved cursor-pointer" onClick={() => openMedicalRecord(visit.CodCli, visit.EvolucaoNoDiaId)} title="Abrir prontuário com a evolução salva"><CheckCircle2 size={11} />Histórico salvo</button>}
                                  </div>
                                  {address && (
                                    <div className="visit-card-directions compact">
                                      <a href={mapsUrl(address)} target="_blank" rel="noreferrer" title="Abrir no Google Maps"><MapPin size={12} />Maps</a>
                                      <a href={wazeUrl(address)} target="_blank" rel="noreferrer" title="Abrir no Waze"><MapPin size={12} />Waze</a>
                                    </div>
                                  )}
                                </div>

                                {overdue && (
                                  <div className="visit-overdue-banner" role="status">
                                    <AlertTriangle size={14} />
                                    <span>{visit.EvolucaoNoDiaId ? 'Evolução já salva hoje — clique no ícone verde (✓) para confirmar como realizada ou regularize o agendamento.' : <>Horário vencido — é obrigatório <strong>remarcar</strong>, marcar como <strong>não realizada</strong> ou <strong>cancelar</strong>.</>}</span>
                                  </div>
                                )}

                                {!overdue && visit.RespostaCliente === 'SOLICITOU_ALTERACAO' && visit.Status === 'CONFIRMADA' && (
                                  <div className="visit-client-alert-banner" role="status">
                                    <BellRing size={14} />
                                    <span>Cliente solicitou remarcação ou cancelamento pelo link. A visita segue confirmada até você remarcar ou cancelar.</span>
                                  </div>
                                )}

                                {visit.MotivoStatus && (
                                  <p className="visit-motivo-box"><strong>Motivo:</strong> {visit.MotivoStatus}</p>
                                )}

                                <div className="visit-card-action-bar">
                                  {(canSendWhatsApp || canMarkDone) && (
                                    <div className="visit-quick-icons">
                                      {canSendWhatsApp && (
                                        <button
                                          type="button"
                                          className={`icon-button whatsapp-icon-btn ${visit.ConviteWhatsAppEm ? 'was-sent' : ''}`}
                                          title={visit.TelefoneExibicao ? `Enviar confirmação no WhatsApp (${visit.TelefoneExibicao})` : 'Enviar confirmação no WhatsApp (telefone não cadastrado)'}
                                          aria-label="Enviar confirmação no WhatsApp"
                                          onClick={() => void dispatchWhatsAppInvite(visit)}
                                        >
                                          <WhatsAppIcon size={16} />
                                        </button>
                                      )}
                                      {canMarkDone && (
                                        <button
                                          type="button"
                                          className={`icon-button btn-pastel-done-icon ${visit.EvolucaoNoDiaId ? 'has-history' : ''}`}
                                          title={visit.EvolucaoNoDiaId ? 'Confirmar visita realizada (evolução já salva no histórico)' : 'Confirmar visita realizada (requer evolução salva)'}
                                          aria-label="Confirmar visita realizada"
                                          onClick={() => void completeVisit(visit)}
                                        >
                                          <CheckCircle2 size={16} />
                                        </button>
                                      )}
                                    </div>
                                  )}

                                  <div className="visit-main-actions">
                                    {overdue && clinicalSettings.bloquearAcaoVisitaDataAnterior ? (
                                      <>
                                        <button type="button" className="btn-pastel-reschedule small" onClick={() => openReschedule(visit)}><Pencil size={13} />Remarcar</button>
                                        <button type="button" className="btn-pastel-warn small" onClick={() => openRegularizeModal(visit, 'NAO_REALIZADA')}>Não realizada</button>
                                        <button type="button" className="btn-pastel-cancel small" onClick={() => openRegularizeModal(visit, 'CANCELADA')}>Cancelar</button>
                                      </>
                                    ) : (
                                      <>
                                        {visit.Status === 'PENDENTE' && <button type="button" className="btn-pastel-confirm small" onClick={() => void updateVisit(visit.VisitaId, 'CONFIRMADA')}>Confirmar</button>}
                                        {visit.Status === 'CONFIRMADA' && <button type="button" className="primary small" onClick={() => void startVisit(visit.VisitaId)}>Iniciar</button>}
                                        {visit.Status === 'EM_ATENDIMENTO' && <button type="button" className="primary small" onClick={() => selectPatient(visit.CodCli, visit.VisitaId)}>Registrar evolução</button>}
                                        {['PENDENTE', 'CONFIRMADA', 'NAO_REALIZADA'].includes(visit.Status) && <button type="button" className="btn-pastel-reschedule small" onClick={() => openReschedule(visit)} title="Remarcar visita"><Pencil size={13} />Remarcar</button>}
                                        {overdue && <button type="button" className="btn-pastel-warn small" onClick={() => openRegularizeModal(visit, 'NAO_REALIZADA')}>Não realizada</button>}
                                        {['PENDENTE', 'CONFIRMADA'].includes(visit.Status) && <button type="button" className="icon-button btn-pastel-cancel-icon" title="Cancelar visita" aria-label="Cancelar visita" onClick={() => openRegularizeModal(visit, 'CANCELADA')}><X size={16} /></button>}
                                        {visit.Status === 'REALIZADA' && <button type="button" className="btn-pastel-confirm small" onClick={() => openMedicalRecord(visit.CodCli, visit.EvolucaoNoDiaId)}>Ver prontuário</button>}
                                      </>
                                    )}
                                    {canDeleteRecords && (
                                      <button type="button" className="icon-button danger-icon-btn" title="Excluir registro da visita" aria-label="Excluir registro da visita" onClick={() => void deleteVisit(visit)}>
                                        <Trash2 size={15} />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </article>
                          )
                        })}
                      </div>
                      <footer className="agenda-day-footer">
                        <CalendarDays size={14} />
                        <span><strong>{dayVisits.filter(v => v.Status !== 'CANCELADA').length}</strong> {dayVisits.filter(v => v.Status !== 'CANCELADA').length === 1 ? 'visita programada para este dia' : 'visitas programadas para este dia'}</span>
                      </footer>
                    </>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>}

        {view === 'pacientes' && <div className="patient-layout"><section className="patient-directory">
  <div className="page-heading compact"><div><span className="eyebrow">CUIDADO CONTÍNUO</span><h1>Atendimento clínico</h1><p>Busque o idoso para consultar a ficha e registrar o atendimento.</p></div></div>
  <div className="patient-search-wrap">
    <label className="search-box" htmlFor="patient-search"><Search size={17} aria-hidden="true" /><input id="patient-search" aria-label="Buscar idoso por nome, bairro ou código" role="combobox" aria-autocomplete="list" aria-expanded={Boolean(patientSearch.trim())} aria-controls="patient-search-results" aria-activedescendant={filteredPatients.length ? `patient-option-${filteredPatients[activeSuggestion]?.id}` : undefined} onKeyDown={handlePatientSearchKeyDown} value={patientSearch} onChange={e => { setPatientSearch(e.target.value); setActiveSuggestion(0) }} placeholder="Buscar por nome, bairro ou código" />{patientSearch.trim() ? <span>{`${filteredPatients.length}${filteredPatients.length === 8 ? '+' : ''}`}</span> : null}</label>
    {patientSearch.trim() ? <div className="directory-list autocomplete-results" id="patient-search-results" role="listbox" aria-label="Resultados da busca de idosos">
      {filteredPatients.map((item, index) => <button id={`patient-option-${item.id}`} role="option" aria-selected={activeSuggestion === index} className={`directory-item ${activeSuggestion === index ? 'suggestion-active' : ''}`} key={item.id} onMouseEnter={() => setActiveSuggestion(index)} onClick={() => selectPatient(item.id)}><div className="avatar patient-avatar">{initials(item.nome || item.razao || 'P')}</div><div className="directory-copy"><strong>{item.nome || item.razao}</strong><span><small className="neighborhood-badge">{neighborhoodLabel(item.bairro)}</small>{years(item.data_nascimento) ? ` · ${years(item.data_nascimento)} anos` : ''} · #{item.id}</span></div><ChevronRight size={16} /></button>)}
      {filteredPatients.length === 0 && <div className="directory-empty">{patientSearch.trim().length < 2 && !/^#?\d{1,10}$/.test(patientSearch.trim()) ? 'Digite ao menos 2 caracteres para pesquisar.' : loaded ? 'Nenhum idoso com escala ativa corresponde à busca.' : 'Carregando idosos…'}</div>}
      {filteredPatients.length === 8 && <div className="autocomplete-hint">Refine a busca para localizar outro idoso.</div>}
    </div> : <div className={`directory-prompt ${patient ? 'selected-patient-prompt' : ''}`}>{patient ? <><span className="directory-prompt-label">PACIENTE EM ATENDIMENTO</span><strong>{patient.nome || patient.razao}</strong><span>Ficha #{patient.id}{patient.bairro ? ` · ${patient.bairro}` : ''}</span></> : <><div className="empty-icon"><UsersRound size={21} /></div><strong>Encontre um idoso</strong><span>Digite o nome, bairro ou código no campo acima.</span></>}</div>}
  </div>
</section>
        <section className="patient-detail"><PatientWorkspace patient={patient} scale={patientScale} profile={medicalProfilePatientId === patient?.id ? medicalProfile : null} evolutions={evolutionsPatientId === patient?.id ? evolutions : []} form={form} setForm={updatePatientForm} saving={saving} draftState={draftState} draftOwnerName={draftOwnerName} onSave={event => saveEvolution(event, activeVisitId || undefined)} onToggle={toggleList} plan={carePlanPatientId === patient?.id ? carePlan : null} planVersions={carePlanPatientId === patient?.id ? carePlanVersions : []} planDraft={carePlanPatientId === patient?.id ? carePlanDraft : blankCarePlan} setPlanDraft={setCarePlanDraft} savingPlan={savingCarePlan} onSavePlan={saveCarePlan} canDelete={canDeleteRecords} onDeleteEvolution={deleteEvolution} onOpenMedicalRecord={openMedicalRecord} /></section>
      </div>}
      {view === 'prontuario' && recordPatientId && (
        <MedicalRecordWorkspace
          patientId={recordPatientId}
          initialEvolutionId={recordEvolutionId}
          canDelete={canDeleteRecords}
          printFooter={clinicalSettings.rodapeProntuario}
          onBack={() => { setView(recordReturnView); window.history.replaceState(null, '', window.location.pathname) }}
          onNewEvolution={id => selectPatient(id)}
        />
      )}
      {view === 'pendencias' && <PendingWorkspace items={notifications} isAdmin={isAdmin} onOpen={openNotification} />}
      {view === 'intercorrencias' && <IntercurrenceWorkspace patients={patients} initialPatientId={patient?.id} visitId={activeVisitId} isAdmin={isAdmin} canDelete={canDeleteRecords} onOpenMedicalRecord={id => openMedicalRecord(id)} />}
      {view === 'relatorios' && isAdmin && <ReportsWorkspace onOpenMedicalRecord={openMedicalRecord} />}
      {view === 'acessos' && isAdmin && <AccessWorkspace onAccessChanged={() => { void loadVisits().catch(() => undefined) }} />}
      {view === 'configuracoes' && isAdmin && (
        <SettingsWorkspace
          onSaved={nextSettings => {
            setClinicalSettings(nextSettings)
            void loadNotifications().catch(() => undefined)
          }}
        />
      )}
      </div>
    </section>
    {phoneModal && (
      <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !phoneModal.saving) setPhoneModal(null) }}>
        <section className="booking-modal phone-prompt-modal" role="dialog" aria-modal="true" aria-labelledby="phone-modal-title">
          <div className="modal-header">
            <div>
              <span className="eyebrow">WHATSAPP DO CLIENTE</span>
              <h2 id="phone-modal-title">{phoneModal.step === 'ask' ? 'Telefone não cadastrado' : 'Cadastrar WhatsApp'}</h2>
              <p>{phoneModal.visit.NomePaciente || `Idoso #${phoneModal.visit.CodCli}`}{phoneModal.visit.ResponsavelNome ? ` · Resp.: ${phoneModal.visit.ResponsavelNome}` : ''}</p>
            </div>
            <button type="button" className="icon-button" onClick={() => !phoneModal.saving && setPhoneModal(null)} aria-label="Fechar"><X size={18} /></button>
          </div>
          {phoneModal.step === 'ask' ? (
            <div className="access-modal-form">
              <div className="phone-missing-box">
                <WhatsAppIcon size={22} />
                <div>
                  <strong>Nenhum telefone válido foi encontrado no cadastro.</strong>
                  <span>Deseja cadastrar o número agora para atualizar a ficha e já enviar a confirmação pelo WhatsApp?</span>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="secondary" onClick={() => setPhoneModal(null)}>Não</button>
                <button type="button" className="primary" onClick={() => setPhoneModal(current => current ? { ...current, step: 'form' } : null)}>
                  <Check size={16} />Sim, cadastrar telefone
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={saveMissingPhoneAndOpenWhatsApp} className="access-modal-form">
              {error && <div className="alert error" role="alert"><AlertTriangle size={15} /><span>{error}</span></div>}
              {phoneModal.visit.ResponsavelCodCli && (
                <div className="phone-target-selector" role="radiogroup" aria-label="Salvar telefone em qual cadastro">
                  <button
                    type="button"
                    className={phoneModal.target === 'responsavel' ? 'active' : ''}
                    onClick={() => setPhoneModal(current => current ? { ...current, target: 'responsavel' } : null)}
                  >
                    <strong>Responsável / Contratante</strong>
                    <small>{phoneModal.visit.ResponsavelNome || `#${phoneModal.visit.ResponsavelCodCli}`}</small>
                  </button>
                  <button
                    type="button"
                    className={phoneModal.target === 'paciente' ? 'active' : ''}
                    onClick={() => setPhoneModal(current => current ? { ...current, target: 'paciente' } : null)}
                  >
                    <strong>Cadastro do Idoso</strong>
                    <small>{phoneModal.visit.NomePaciente || `#${phoneModal.visit.CodCli}`}</small>
                  </button>
                </div>
              )}
              <label className="input-field">
                <span>WhatsApp com DDD *</span>
                <input
                  id="missing-phone-input"
                  type="tel"
                  inputMode="tel"
                  autoFocus
                  value={phoneModal.value}
                  onChange={e => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 11)
                    let masked = digits
                    if (digits.length > 7) masked = `${digits.slice(0, 2)} ${digits.slice(2, 7)}-${digits.slice(7)}`
                    else if (digits.length > 2) masked = `${digits.slice(0, 2)} ${digits.slice(2)}`
                    setPhoneModal(current => current ? { ...current, value: masked } : null)
                  }}
                  placeholder="Ex.: 71 99999-9999"
                  required
                />
              </label>
              <div className="modal-footer">
                <button type="button" className="secondary" disabled={phoneModal.saving} onClick={() => setPhoneModal(null)}>Cancelar</button>
                <button type="submit" className="primary" disabled={phoneModal.saving}>
                  <WhatsAppIcon size={15} />{phoneModal.saving ? 'Salvando…' : 'Salvar e abrir WhatsApp'}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    )}
    {regularizeModal && (
      <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setRegularizeModal(null) }}>
        <section className="booking-modal" role="dialog" aria-modal="true" aria-labelledby="regularize-title">
          <div className="modal-header">
            <div>
              <span className="eyebrow">REGULARIZAÇÃO DE AGENDAMENTO</span>
              <h2 id="regularize-title">{regularizeModal.status === 'NAO_REALIZADA' ? 'Marcar como não realizada' : 'Cancelar visita'}</h2>
              <p>{regularizeModal.visit.NomePaciente || `Idoso #${regularizeModal.visit.CodCli}`} · {new Date(regularizeModal.visit.DataHora).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
            </div>
            <button type="button" className="icon-button" onClick={() => setRegularizeModal(null)} aria-label="Fechar"><X size={18} /></button>
          </div>
          <form onSubmit={submitRegularization} className="access-modal-form">
            {error && <div className="alert error" role="alert"><AlertTriangle size={15} /><span>{error}</span></div>}
            <div className="regularize-quick-reasons">
              <span>Motivos rápidos (opcional)</span>
              <div>
                {quickRegularizeReasons.map(reason => (
                  <button
                    key={reason}
                    type="button"
                    className={`regularize-chip ${regularizeMotivo === reason ? 'active' : ''}`}
                    onClick={() => setRegularizeMotivo(reason)}
                  >
                    {reason}
                  </button>
                ))}
              </div>
            </div>
            <label className="input-field">
              <span>Justificativa / observação (opcional)</span>
              <textarea
                rows={3}
                maxLength={300}
                value={regularizeMotivo}
                onChange={e => setRegularizeMotivo(e.target.value)}
                placeholder="Descreva o motivo para constar no histórico e na auditoria."
              />
            </label>
            <div className="modal-footer">
              <button type="button" className="secondary" onClick={() => setRegularizeModal(null)}>Voltar</button>
              <button type="submit" className="primary" disabled={regularizing}>
                <Check size={16} />{regularizing ? 'Salvando…' : regularizeModal.status === 'NAO_REALIZADA' ? 'Confirmar não realizada' : 'Confirmar cancelamento'}
              </button>
            </div>
          </form>
        </section>
      </div>
    )}
    {completedSummary && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setCompletedSummary(null) }}><section className="summary-modal" role="dialog" aria-modal="true" aria-labelledby="summary-title"><div className="modal-header"><div><span className="eyebrow">VISITA CONCLUÍDA</span><h2 id="summary-title">Resumo para compartilhar</h2><p>{completedSummary.phoneWa ? `Destinatário preenchido automaticamente: ${completedSummary.recipientName || 'Responsável'} (${completedSummary.phoneDisplay || completedSummary.phoneWa}).` : 'Nenhum telefone WhatsApp encontrado no cadastro — confira o contato antes de enviar.'}</p></div><button className="icon-button" onClick={() => setCompletedSummary(null)} aria-label="Fechar resumo"><X size={19} /></button></div><pre className="summary-preview">{completedSummary.text}</pre><div className="modal-footer"><button type="button" className="secondary" onClick={() => setCompletedSummary(null)}>Fechar</button><button type="button" className="secondary" onClick={copyCompletedSummary}>{summaryCopied ? <Check size={16} /> : <ClipboardList size={16} />}{summaryCopied ? 'Copiado' : 'Copiar resumo'}</button><a className="primary" href={`https://wa.me/${completedSummary.phoneWa || ''}?text=${encodeURIComponent(completedSummary.text)}`} target="_blank" rel="noreferrer"><WhatsAppIcon size={15} />{completedSummary.phoneWa ? 'Enviar no WhatsApp' : 'Abrir WhatsApp'}<ChevronRight size={16} /></a></div></section></div>}
    {bookingOpen && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) { setBookingOpen(false); setBookingVisitId(null); setBookingConflict(null) } }}><section className="booking-modal booking-modal-grouped" role="dialog" aria-modal="true" aria-labelledby="booking-title"><div className="modal-header"><div><span className="eyebrow">ORGANIZAÇÃO DO CUIDADO</span><h2 id="booking-title">{bookingVisitId ? 'Remarcar visita' : 'Agendar visitas'}</h2><p>{bookingVisitId ? 'Escolha uma nova data e horário.' : clinicalSettings.exigirEscalaAtiva ? 'Busque direto pelo idoso ou selecione um bairro para listar idosos com escala ativa.' : 'Busque direto pelo idoso ou filtre por bairro para agendar uma ou mais visitas.'}</p></div><button className="icon-button" onClick={() => { setBookingOpen(false); setBookingVisitId(null); setBookingConflict(null) }} aria-label="Fechar"><X size={19} /></button></div><form onSubmit={createVisit}>
      {error && <div className="alert error" role="alert" style={{ marginBottom: 12 }}><AlertTriangle size={15} /><span>{error}</span></div>}
      {bookingConflict && (
        <div className="booking-conflict-box" role="alert">
          <div className="booking-conflict-copy">
            <AlertTriangle size={18} />
            <div>
              <strong>Atenção ao intervalo entre visitas</strong>
              <p>{bookingConflict.message}</p>
            </div>
          </div>
          {bookingConflict.canConfirm && (
            <div className="booking-conflict-actions">
              <button type="button" className="secondary small" onClick={() => setBookingConflict(null)}>Ajustar horário</button>
              <button type="button" className="primary small" onClick={() => void submitVisitRequest(true)}>
                <Check size={14} />Confirmar mesmo assim
              </button>
            </div>
          )}
        </div>
      )}
      {!bookingVisitId && <div className="booking-selection-workspace">
        <>
          <div className="booking-neighborhood-picker">
            <label htmlFor="booking-neighborhood-search">Bairro da visita <span>Opcional</span></label>
            <div className={`booking-search-control ${bookingNeighborhood ? 'has-selection' : ''}`}>
              <Search size={17} aria-hidden="true" />
              <input id="booking-neighborhood-search" type="text" role="combobox" aria-autocomplete="list" aria-expanded={bookingNeighborhoodOpen && bookingNeighborhoodSuggestions.length > 0} aria-controls="booking-neighborhood-suggestions" aria-activedescendant={bookingNeighborhoodOpen && bookingNeighborhoodSuggestions[activeBookingNeighborhoodSuggestion] ? `booking-neighborhood-option-${activeBookingNeighborhoodSuggestion}` : undefined} placeholder="Pesquise um bairro (opcional)" value={bookingNeighborhood || bookingNeighborhoodSearch} readOnly={Boolean(bookingNeighborhood)} onFocus={() => setBookingNeighborhoodOpen(true)} onBlur={() => window.setTimeout(() => setBookingNeighborhoodOpen(false), 120)} onChange={event => { setBookingNeighborhoodSearch(event.target.value); setBookingNeighborhoodOpen(true); setActiveBookingNeighborhoodSuggestion(0) }} onKeyDown={handleBookingNeighborhoodKeyDown} />
              {bookingNeighborhood ? <button type="button" className="booking-clear-search" onMouseDown={event => event.preventDefault()} onClick={clearBookingNeighborhood} aria-label="Remover bairro selecionado"><X size={16} /></button> : <span className="booking-search-shortcut" aria-hidden="true">Filtrar</span>}
            </div>
            {bookingNeighborhoodOpen && bookingNeighborhoodSuggestions.length > 0 && <div id="booking-neighborhood-suggestions" className="booking-suggestions" role="listbox" aria-label="Bairros disponíveis">{bookingNeighborhoodSuggestions.map((group, index) => <button id={`booking-neighborhood-option-${index}`} type="button" role="option" aria-selected={activeBookingNeighborhoodSuggestion === index} className={`booking-suggestion ${activeBookingNeighborhoodSuggestion === index ? 'active' : ''}`} key={neighborhoodKey(group.neighborhood)} onMouseEnter={() => setActiveBookingNeighborhoodSuggestion(index)} onMouseDown={event => event.preventDefault()} onClick={() => chooseBookingNeighborhood(group.neighborhood)}><span><strong>{group.neighborhood}</strong><small>{group.patients.length} {group.patients.length === 1 ? 'idoso' : 'idosos'}{clinicalSettings.exigirEscalaAtiva ? ' com escala ativa' : ''}</small></span><ChevronRight size={16} /></button>)}</div>}
            {!bookingNeighborhood && bookingNeighborhoodSearch.trim() && bookingCandidatesLoading && <p className="booking-field-hint">Buscando bairros com idosos elegíveis…</p>}
            {!bookingNeighborhood && bookingNeighborhoodSearch.trim() && !bookingCandidatesLoading && !bookingNeighborhoodSuggestions.length && <p className="booking-field-hint">Nenhum bairro encontrado para “{bookingNeighborhoodSearch.trim()}”.</p>}
          </div>
          <div className="booking-patient-picker">
            <label htmlFor="booking-patient-search">Idoso <span>Nome, código, CPF ou responsável</span></label>
            <div className="booking-search-control booking-patient-search">
              <Search size={17} aria-hidden="true" />
              <input id="booking-patient-search" type="text" autoComplete="off" placeholder={bookingNeighborhood ? `Filtrar idosos em ${bookingNeighborhood}…` : 'Busque direto por nome, código ou CPF'} value={bookingPatientSearch} onChange={event => setBookingPatientSearch(event.target.value)} />
              {bookingPatientSearch && <button type="button" className="booking-clear-search" onClick={() => setBookingPatientSearch('')} aria-label="Limpar busca de idoso"><X size={16} /></button>}
            </div>
            {(bookingNeighborhood || bookingPatientSearch.trim()) && <div className="booking-patient-results" aria-label="Resultados da busca de idosos">{bookingCandidatesLoading ? <div className="booking-no-results">Pesquisando idosos…</div> : bookingGroupPatients.length ? bookingGroupPatients.map(item => { const id = String(item.id); const checked = bookingPatients.includes(id); return <label className={`booking-patient-option ${checked ? 'selected' : ''}`} key={id}><input type="checkbox" checked={checked} onChange={() => toggleBookingPatient(id, bookingNeighborhood || item.bairro?.trim() || '')} /><span><strong>{bookingPatientLabel(item)}</strong><small>Ficha #{item.id}{!bookingNeighborhood && item.bairro ? ` · ${neighborhoodLabel(item.bairro)}` : ''}{years(item.data_nascimento) ? ` · ${years(item.data_nascimento)} anos` : ''}</small></span></label>}) : <div className="booking-no-results">Nenhum idoso{clinicalSettings.exigirEscalaAtiva ? ' com escala ativa' : ''} encontrado{bookingNeighborhood ? ` em ${bookingNeighborhood}` : ''}.</div>}</div>}
          </div>
          {bookingPatients.length > 0 && <div className="booking-selected-patients"><div className="booking-selected-heading"><strong>Selecionados</strong><span>{bookingPatients.length}</span></div>{bookingPatients.map(id => { const item = getBookingPatient(id); const label = item ? bookingPatientLabel(item) : `Idoso #${id}`; return <div className="booking-selected-patient" key={id}><span><strong>{label}</strong><small>Ficha #{id}{item && years(item.data_nascimento) ? ` · ${years(item.data_nascimento)} anos` : ''}</small></span><button type="button" className="booking-clear-search" onClick={() => toggleBookingPatient(id, bookingNeighborhood)} aria-label={`Remover ${label}`}><X size={16} /></button></div>})}</div>}
        </>
      </div>}
      {bookingVisitId && <div className="booking-date-readonly"><CalendarDays size={15} />{(() => { const item = getBookingPatient(bookingPatient); return item ? bookingPatientLabel(item) : `Idoso #${bookingPatient}` })()}</div>}
      {isAdmin && !bookingVisitId && <label className="input-field admin-nurse-field"><span>Enfermeira responsável</span><div className="select-wrap"><select value={bookingNurse} onChange={event => setBookingNurse(event.target.value)} required><option value="">Selecione uma enfermeira habilitada</option>{nurses.map(item => <option value={item.id} key={item.id}>{item.nome}</option>)}</select><ChevronDown size={15} /></div></label>}
      <div className="booking-fields"><label className="input-field"><span>Data da visita</span><input type="date" value={bookingDate} onChange={event => changeBookingDate(event.target.value)} min={clinicalSettings.bloquearHorarioPassado ? dayKey(new Date()) : undefined} required /></label><label className="input-field"><span>{bookingVisitId || bookingSelection.length <= 1 ? 'Horário' : 'Primeiro horário'}</span><input type="time" value={bookingTime} onChange={event => { setBookingTime(event.target.value); setBookingConflict(null) }} min={clinicalSettings.bloquearHorarioPassado && bookingDate === dayKey(new Date()) ? currentLocalTime() : undefined} required /></label></div>
      {!bookingVisitId && bookingSelection.length > 1 && <div className="booking-sequence"><strong>{bookingSelection.length} visitas{bookingNeighborhood ? ` · ${bookingNeighborhood}` : ''}</strong>{bookingSelection.map((id, index) => { const item = getBookingPatient(id); const slot = batchTimeSlots[index]; return <div key={id}><span>{index + 1}. {item ? bookingPatientLabel(item) : `Idoso #${id}`}</span><time>{slot && slot.date === bookingDate ? slot.time : 'Fora do dia'}</time></div> })}<small>{batchSpacingMinutes > 0 ? `Espaçamento sugerido de ${batchSpacingMinutes} minutos entre cada visita.` : 'Sem espaçamento automático configurado entre as visitas.'}</small></div>}
      {!bookingVisitId && bookingSelection.length === 0 && <p className="booking-help">{clinicalSettings.exigirEscalaAtiva ? 'Busque direto pelo idoso ou filtre por um bairro para selecionar um ou mais idosos com escala ativa.' : 'Busque direto pelo idoso ou filtre por um bairro para selecionar um ou mais idosos.'}</p>}
      <div className="modal-footer"><button type="button" className="secondary" onClick={() => { setBookingOpen(false); setBookingVisitId(null); setBookingConflict(null) }}>Voltar</button><button className="primary" disabled={bookingVisitId ? !bookingPatient : !bookingSelection.length || (isAdmin && !bookingNurse) || batchTimeSlots.some(slot => slot.date !== bookingDate)}><CalendarDays size={16} />{bookingVisitId ? 'Salvar novo horário' : bookingSelection.length > 1 ? `Agendar ${bookingSelection.length} visitas` : 'Adicionar à agenda'}</button></div>
    </form></section></div>}
  </main>
}

