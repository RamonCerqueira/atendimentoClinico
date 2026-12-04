'use client'

import { useMemo, useState } from 'react'
import {
  AlertTriangle, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Columns3,
  List, MapPin, Pencil, Plus, Trash2, UserRound, X,
} from 'lucide-react'
import {
  getEffectiveVisitStatus, getVisitStatusLabel, isVisitMissedOrOverdue, isVisitOverdue,
} from '@/lib/visitScheduleRules'
import WhatsAppIcon from './whatsapp-icon'

export type CalendarViewMode = 'month' | 'week' | 'day' | 'list'

export type CalendarVisit = {
  VisitaId: number
  CodCli: number
  DataHora: string
  Status: string
  NomePaciente?: string
  Endereco?: string
  Bairro?: string
  Cidade?: string
  ResponsavelCodCli?: number | null
  ResponsavelNome?: string | null
  TelefoneWhatsApp?: string | null
  TelefoneExibicao?: string | null
  TelefoneOrigem?: 'responsavel' | 'paciente' | null
  Enfermeira?: string
  EnfermeiraCodUsu?: number
  MotivoStatus?: string | null
  TokenConfirmacao?: string | null
  RespostaCliente?: string | null
  RespostaClienteEm?: string | null
  ConviteWhatsAppEm?: string | null
  EvolucaoNoDiaId?: number | null
}

const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const dayHours = Array.from({ length: 14 }, (_, idx) => idx + 7) // 07:00 às 20:00

const statusClass: Record<string, string> = {
  PENDENTE: 'pending',
  CONFIRMADA: 'confirmed',
  EM_ATENDIMENTO: 'in-progress',
  CANCELADA: 'cancelled',
  REALIZADA: 'completed',
  NAO_REALIZADA: 'missed',
  VENCIDA: 'overdue',
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function parseDateKey(key: string) {
  return new Date(`${key}T12:00:00`)
}

function addDays(date: Date, delta: number) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta, 12, 0, 0)
  return next
}

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

export default function VisitCalendar({
  month,
  selectedDate,
  viewMode,
  onChangeViewMode,
  visits,
  now,
  isAdmin,
  canDelete,
  filterValue,
  filterOptions,
  onFilterChange,
  nurseFilterOptions = [],
  nurseFilterValue = '',
  onNurseFilterChange,
  loading,
  loadError,
  onRetry,
  onSelectDate,
  onChangeMonth,
  onMoveVisit,
  onAddVisit,
  onOpenPatient,
  onConfirmVisit,
  onStartVisit,
  onRescheduleVisit,
  onRegularizeVisit,
  onCompleteVisit,
  onWhatsAppVisit,
  onOpenMedicalRecord,
  onDeleteVisit,
}: {
  month: Date
  selectedDate: string
  viewMode: CalendarViewMode
  onChangeViewMode: (mode: CalendarViewMode) => void
  visits: CalendarVisit[]
  now: Date
  isAdmin: boolean
  canDelete: boolean
  filterValue: string
  filterOptions: string[]
  onFilterChange: (value: string) => void
  nurseFilterOptions?: Array<{ id: number; nome: string }>
  nurseFilterValue?: string
  onNurseFilterChange?: (value: string) => void
  loading: boolean
  loadError: string
  onRetry: () => void
  onSelectDate: (date: string) => void
  onChangeMonth: (delta: number) => void
  onMoveVisit: (visitId: number, date: string) => void
  onAddVisit: (date: string, time?: string) => void
  onOpenPatient: (codCli: number, visitId?: number) => void
  onConfirmVisit: (visitId: number) => void
  onStartVisit: (visitId: number) => void
  onRescheduleVisit: (visit: CalendarVisit) => void
  onRegularizeVisit: (visit: CalendarVisit, targetStatus: 'NAO_REALIZADA' | 'CANCELADA') => void
  onCompleteVisit: (visit: CalendarVisit) => void
  onWhatsAppVisit: (visit: CalendarVisit) => void
  onOpenMedicalRecord: (codCli: number, evolucaoId?: number | null) => void
  onDeleteVisit: (visit: CalendarVisit) => void
}) {
  const [draggingVisit, setDraggingVisit] = useState<number | null>(null)
  const [listFilter, setListFilter] = useState<'all' | 'scheduled' | 'overdue' | 'completed' | 'cancelled'>('all')

  const today = dateKey(now)
  const selectedObj = parseDateKey(selectedDate)

  // Semana contendo o dia selecionado (Dom..Sáb)
  const weekStart = addDays(selectedObj, -selectedObj.getDay())
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart.getTime()])

  // Grade mensal (35 ou 42 células)
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1)
  const offset = firstDay.getDay()
  const gridStart = new Date(firstDay.getFullYear(), firstDay.getMonth(), 1 - offset)
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cellCount = Math.ceil((offset + daysInMonth) / 7) * 7
  const cells = Array.from({ length: cellCount }, (_, index) => new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index))

  const visitsByDate = useMemo(() => {
    const map = new Map<string, CalendarVisit[]>()
    for (const visit of visits) {
      const key = dateKey(new Date(visit.DataHora))
      map.set(key, [...(map.get(key) || []), visit])
    }
    return map
  }, [visits])

  // Visitas do mês atual (para o resumo e modo Lista)
  const monthVisits = useMemo(() => {
    const m = month.getMonth()
    const y = month.getFullYear()
    return visits.filter(v => {
      const d = new Date(v.DataHora)
      return d.getMonth() === m && d.getFullYear() === y
    })
  }, [visits, month])

  const periodVisits = useMemo(() => {
    if (viewMode === 'week') {
      const startKey = dateKey(weekDays[0]!)
      const endKey = dateKey(weekDays[6]!)
      return visits.filter(v => {
        const k = dateKey(new Date(v.DataHora))
        return k >= startKey && k <= endKey
      })
    }
    if (viewMode === 'day') return visitsByDate.get(selectedDate) || []
    return monthVisits
  }, [viewMode, weekDays, visits, visitsByDate, selectedDate, monthVisits])

  const periodNonCancelled = periodVisits.filter(v => v.Status !== 'CANCELADA')
  const periodOverdueOrMissed = periodNonCancelled.filter(v => isVisitMissedOrOverdue(v.Status, v.DataHora, now)).length
  const periodCompleted = periodNonCancelled.filter(v => v.Status === 'REALIZADA').length
  const periodPending = periodNonCancelled.filter(v => v.Status === 'PENDENTE' && !isVisitOverdue(v.Status, v.DataHora, now)).length
  const periodConfirmed = periodNonCancelled.filter(v => ['CONFIRMADA', 'EM_ATENDIMENTO'].includes(v.Status) && !isVisitOverdue(v.Status, v.DataHora, now)).length

  const listItems = useMemo(() => {
    return monthVisits.filter(v => {
      if (listFilter === 'all') return true
      if (listFilter === 'completed') return v.Status === 'REALIZADA'
      if (listFilter === 'cancelled') return v.Status === 'CANCELADA'
      if (listFilter === 'overdue') return isVisitMissedOrOverdue(v.Status, v.DataHora, now)
      return ['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO'].includes(v.Status) && !isVisitOverdue(v.Status, v.DataHora, now)
    })
  }, [monthVisits, listFilter, now])

  function navigatePeriod(delta: number) {
    if (viewMode === 'week') {
      onSelectDate(dateKey(addDays(selectedObj, delta * 7)))
      return
    }
    if (viewMode === 'day') {
      onSelectDate(dateKey(addDays(selectedObj, delta)))
      return
    }
    onChangeMonth(delta)
  }

  const headingTitle = useMemo(() => {
    if (viewMode === 'week') {
      const a = weekDays[0]!.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
      const b = weekDays[6]!.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
      return `${a} – ${b}`
    }
    if (viewMode === 'day') {
      return new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(selectedObj)
    }
    return new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(month)
  }, [viewMode, weekDays, selectedObj, month])

  const periodNoun = viewMode === 'week' ? 'na semana' : viewMode === 'day' ? 'no dia' : 'no mês'

  function renderCompactActions(visit: CalendarVisit) {
    const overdue = isVisitOverdue(visit.Status, visit.DataHora, now)
    const canMarkDone = ['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO'].includes(visit.Status)
    if (overdue) {
      return (
        <>
          {canMarkDone && (
            <button
              type="button"
              className={`icon-button btn-pastel-done-icon ${visit.EvolucaoNoDiaId ? 'has-history' : ''}`}
              title={visit.EvolucaoNoDiaId ? 'Confirmar visita realizada (evolução já salva no histórico)' : 'Confirmar visita realizada (requer evolução salva)'}
              aria-label="Confirmar visita realizada"
              onClick={() => onCompleteVisit(visit)}
            >
              <CheckCircle2 size={16} />
            </button>
          )}
          <button type="button" className="btn-pastel-reschedule small" onClick={() => onRescheduleVisit(visit)}><Pencil size={13} />Remarcar</button>
          <button type="button" className="btn-pastel-warn small" onClick={() => onRegularizeVisit(visit, 'NAO_REALIZADA')}>Não realizada</button>
          <button type="button" className="btn-pastel-cancel small" onClick={() => onRegularizeVisit(visit, 'CANCELADA')}>Cancelar</button>
          {canDelete && <button type="button" className="icon-button danger-icon-btn" title="Excluir registro" aria-label="Excluir registro" onClick={() => onDeleteVisit(visit)}><Trash2 size={14} /></button>}
        </>
      )
    }
    return (
      <>
        {canMarkDone && (
          <button
            type="button"
            className={`icon-button btn-pastel-done-icon ${visit.EvolucaoNoDiaId ? 'has-history' : ''}`}
            title={visit.EvolucaoNoDiaId ? 'Confirmar visita realizada (evolução já salva no histórico)' : 'Confirmar visita realizada (requer evolução salva)'}
            aria-label="Confirmar visita realizada"
            onClick={() => onCompleteVisit(visit)}
          >
            <CheckCircle2 size={16} />
          </button>
        )}
        {['PENDENTE', 'CONFIRMADA'].includes(visit.Status) && (
          <button
            type="button"
            className={`icon-button whatsapp-icon-btn ${visit.ConviteWhatsAppEm ? 'was-sent' : ''}`}
            title={visit.TelefoneExibicao ? `Enviar confirmação via WhatsApp (${visit.TelefoneExibicao})` : 'Enviar confirmação via WhatsApp (telefone não cadastrado)'}
            aria-label="Enviar confirmação via WhatsApp"
            onClick={() => onWhatsAppVisit(visit)}
          >
            <WhatsAppIcon size={16} />
          </button>
        )}
        {visit.Status === 'PENDENTE' && <button type="button" className="btn-pastel-confirm small" onClick={() => onConfirmVisit(visit.VisitaId)}>Confirmar</button>}
        {visit.Status === 'CONFIRMADA' && <button type="button" className="primary small" onClick={() => onStartVisit(visit.VisitaId)}>Iniciar</button>}
        {visit.Status === 'EM_ATENDIMENTO' && <button type="button" className="primary small" onClick={() => onOpenPatient(visit.CodCli, visit.VisitaId)}>Registrar evolução</button>}
        {['PENDENTE', 'CONFIRMADA', 'NAO_REALIZADA'].includes(visit.Status) && <button type="button" className="btn-pastel-reschedule small" onClick={() => onRescheduleVisit(visit)}><Pencil size={13} />Remarcar</button>}
        {['PENDENTE', 'CONFIRMADA'].includes(visit.Status) && <button type="button" className="icon-button btn-pastel-cancel-icon" title="Cancelar visita" aria-label="Cancelar visita" onClick={() => onRegularizeVisit(visit, 'CANCELADA')}><X size={15} /></button>}
        {visit.Status === 'REALIZADA' && <button type="button" className="btn-pastel-confirm small" onClick={() => onOpenMedicalRecord(visit.CodCli, visit.EvolucaoNoDiaId)}>Prontuário</button>}
        {canDelete && <button type="button" className="icon-button danger-icon-btn" title="Excluir registro" aria-label="Excluir registro" onClick={() => onDeleteVisit(visit)}><Trash2 size={14} /></button>}
      </>
    )
  }

  const daySelectedVisits = visitsByDate.get(selectedDate) || []
  const extraHourVisits = daySelectedVisits.filter(v => {
    const h = new Date(v.DataHora).getHours()
    return h < 7 || h > 20
  })

  return (
    <section className="panel calendar-panel" aria-label="Calendário de visitas">
      <div className="calendar-heading calendar-heading-clean">
        <div className="calendar-heading-row-top">
          <div className="calendar-title-group">
            <span className="eyebrow">CALENDÁRIO OPERACIONAL</span>
            <div className="calendar-title-nav-row">
              <h2>{headingTitle.charAt(0).toUpperCase() + headingTitle.slice(1)}</h2>
              <div className="calendar-navigation compact">
                <button type="button" className="icon-button" onClick={() => navigatePeriod(-1)} aria-label="Período anterior"><ChevronLeft size={16} /></button>
                <button type="button" className="secondary today-button" onClick={() => onSelectDate(today)}>Hoje</button>
                <button type="button" className="icon-button" onClick={() => navigatePeriod(1)} aria-label="Próximo período"><ChevronRight size={16} /></button>
              </div>
            </div>
          </div>

          <div className="calendar-view-switcher" role="tablist" aria-label="Modo de visualização da agenda">
            {([
              ['month', 'Mês', CalendarDays],
              ['week', 'Semana', Columns3],
              ['day', 'Dia', Clock3],
              ['list', 'Lista', List],
            ] as const).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={viewMode === key}
                className={viewMode === key ? 'active' : ''}
                onClick={() => onChangeViewMode(key)}
              >
                <Icon size={14} /><span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="calendar-heading-row-bar">
          <div className="calendar-month-summary">
            <span><strong>{periodNonCancelled.length}</strong> {periodNoun}</span>
            <span><i className="calendar-dot confirmed" />{periodConfirmed} confirmadas</span>
            <span><i className="calendar-dot pending" />{periodPending} pendentes</span>
            {periodOverdueOrMissed > 0 && <span className="summary-overdue"><i className="calendar-dot overdue" />{periodOverdueOrMissed} fora do horário / não realizadas</span>}
            <span><i className="calendar-dot completed" />{periodCompleted} realizadas</span>
          </div>

          {!loading && !loadError && ((isAdmin && nurseFilterOptions.length > 0 && onNurseFilterChange) || filterOptions.length > 1) && (
            <div className="calendar-filter-bar">
              {isAdmin && nurseFilterOptions.length > 0 && onNurseFilterChange && (
                <label className={`calendar-filter-pill ${nurseFilterValue ? 'is-active' : ''}`}>
                  <UserRound size={13} aria-hidden="true" />
                  <select value={nurseFilterValue} onChange={event => onNurseFilterChange(event.target.value)} aria-label="Filtrar visitas do calendário por enfermeira">
                    <option value="">Todas enfermeiras</option>
                    {nurseFilterOptions.map(nurse => <option value={String(nurse.id)} key={nurse.id}>{nurse.nome}</option>)}
                  </select>
                </label>
              )}

              {filterOptions.length > 1 && (
                <label className={`calendar-filter-pill ${filterValue ? 'is-active' : ''}`}>
                  <MapPin size={13} aria-hidden="true" />
                  <select value={filterValue} onChange={event => onFilterChange(event.target.value)} aria-label="Filtrar visitas do calendário por bairro">
                    <option value="">Todos os bairros</option>
                    {filterOptions.map(name => <option value={name} key={name}>{name}</option>)}
                  </select>
                </label>
              )}

              {(nurseFilterValue || filterValue) && (
                <button
                  type="button"
                  className="calendar-filter-clear"
                  onClick={() => { onNurseFilterChange?.(''); onFilterChange('') }}
                  title="Limpar filtros do calendário"
                >
                  <X size={13} />Limpar
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {loading && <div className="calendar-fetch-state" role="status"><span className="spinner" />Atualizando visitas da agenda…</div>}
      {loadError && <div className="calendar-fetch-state calendar-fetch-error" role="alert"><span>{loadError}</span><button type="button" className="secondary small" onClick={onRetry}>Tentar novamente</button></div>}

      {/* VISÃO MÊS */}
      {viewMode === 'month' && (
        <div className="calendar-grid" aria-label="Dias do mês e visitas agendadas">
          {weekdays.map((day, index) => <div className="calendar-weekday" key={`${day}-${index}`}>{day}</div>)}
          {cells.map(date => {
            const key = dateKey(date)
            const dayVisits = visitsByDate.get(key) || []
            const inMonth = date.getMonth() === month.getMonth()
            const isPastDay = key < today
            const hasOverdue = dayVisits.some(v => isVisitOverdue(v.Status, v.DataHora, now))
            return (
              <div
                aria-label={`${date.toLocaleDateString('pt-BR')}, ${dayVisits.length} visitas${isPastDay ? ', data anterior a hoje' : ''}`}
                onDragOver={event => { if (draggingVisit && !isPastDay) event.preventDefault() }}
                onDrop={event => {
                  event.preventDefault()
                  const visitId = Number(event.dataTransfer.getData('text/plain')) || draggingVisit
                  if (visitId && !isPastDay) onMoveVisit(visitId, key)
                  setDraggingVisit(null)
                }}
                key={key}
                className={`calendar-day ${inMonth ? '' : 'outside-month'} ${key === selectedDate ? 'selected' : ''} ${key === today ? 'is-today' : ''} ${isPastDay ? 'past-day' : ''} ${hasOverdue ? 'has-overdue' : ''} ${draggingVisit && !isPastDay ? 'drop-enabled' : ''}`}
              >
                <div className="calendar-day-top">
                  <button type="button" className="calendar-day-select" aria-pressed={key === selectedDate} onClick={() => onSelectDate(key)}>{date.getDate()}</button>
                  {dayVisits.length > 0 && (
                    <span className={`calendar-day-badge ${hasOverdue ? 'badge-overdue' : ''}`} title={`${dayVisits.length} ${dayVisits.length === 1 ? 'visita' : 'visitas'}`}>
                      {dayVisits.length}
                    </span>
                  )}
                </div>
                {dayVisits.length > 0 && (
                  <div className="calendar-visit-list">
                    {dayVisits.slice(0, 3).map(visit => {
                      const eff = getEffectiveVisitStatus(visit.Status, visit.DataHora, now)
                      const movable = ['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO', 'NAO_REALIZADA'].includes(visit.Status)
                      return (
                        <button
                          type="button"
                          draggable={movable}
                          onDragStart={event => {
                            setDraggingVisit(visit.VisitaId)
                            event.dataTransfer.setData('text/plain', String(visit.VisitaId))
                            event.dataTransfer.effectAllowed = 'move'
                          }}
                          onDragEnd={() => setDraggingVisit(null)}
                          onClick={() => onSelectDate(key)}
                          key={visit.VisitaId}
                          className={`calendar-visit-chip ${statusClass[eff] || ''} ${movable ? 'movable' : ''}`}
                          title={`${timeLabel(visit.DataHora)} · ${visit.NomePaciente || `Idoso #${visit.CodCli}`} · ${getVisitStatusLabel(visit.Status, visit.DataHora, now)}${movable ? ' (arraste para um dia futuro para remarcar)' : ''}`}
                        >
                          <span>{timeLabel(visit.DataHora)}</span>
                          <span>{visit.NomePaciente || `Idoso #${visit.VisitaId}`}</span>
                        </button>
                      )
                    })}
                    {dayVisits.length > 3 && <button type="button" className="calendar-more" onClick={() => onSelectDate(key)}>+{dayVisits.length - 3} visitas</button>}
                  </div>
                )}
                {!dayVisits.length && !isPastDay && (
                  <button type="button" className="calendar-add-day" onClick={() => onAddVisit(key)} aria-label={`Agendar visita em ${date.toLocaleDateString('pt-BR')}`} title="Agendar uma visita neste dia">+</button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* VISÃO SEMANA */}
      {viewMode === 'week' && (
        <div className="calendar-week-grid" aria-label="Visão semanal das visitas">
          {weekDays.map(date => {
            const key = dateKey(date)
            const dayVisits = visitsByDate.get(key) || []
            const isPastDay = key < today
            const isSelected = key === selectedDate
            const isToday = key === today
            return (
              <div
                key={key}
                className={`week-col ${isSelected ? 'selected' : ''} ${isToday ? 'is-today' : ''} ${isPastDay ? 'past-day' : ''} ${draggingVisit && !isPastDay ? 'drop-enabled' : ''}`}
                onDragOver={event => { if (draggingVisit && !isPastDay) event.preventDefault() }}
                onDrop={event => {
                  event.preventDefault()
                  const visitId = Number(event.dataTransfer.getData('text/plain')) || draggingVisit
                  if (visitId && !isPastDay) onMoveVisit(visitId, key)
                  setDraggingVisit(null)
                }}
              >
                <div className="week-col-header" onClick={() => onSelectDate(key)}>
                  <div>
                    <small>{weekdays[date.getDay()]}</small>
                    <strong>{date.getDate()}</strong>
                  </div>
                  {!isPastDay && (
                    <button type="button" className="week-add-btn" onClick={e => { e.stopPropagation(); onAddVisit(key) }} title={`Agendar em ${date.toLocaleDateString('pt-BR')}`} aria-label={`Agendar em ${date.toLocaleDateString('pt-BR')}`}>
                      <Plus size={14} />
                    </button>
                  )}
                </div>
                <div className="week-col-body">
                  {!dayVisits.length ? (
                    <span className="week-empty-label">Livre</span>
                  ) : (
                    dayVisits.map(visit => {
                      const eff = getEffectiveVisitStatus(visit.Status, visit.DataHora, now)
                      const label = getVisitStatusLabel(visit.Status, visit.DataHora, now)
                      const movable = ['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO', 'NAO_REALIZADA'].includes(visit.Status)
                      return (
                        <article
                          key={visit.VisitaId}
                          draggable={movable}
                          onDragStart={event => {
                            setDraggingVisit(visit.VisitaId)
                            event.dataTransfer.setData('text/plain', String(visit.VisitaId))
                            event.dataTransfer.effectAllowed = 'move'
                          }}
                          onDragEnd={() => setDraggingVisit(null)}
                          onClick={() => onSelectDate(key)}
                          className={`week-visit-card ${statusClass[eff] || ''}`}
                        >
                          <div className="week-visit-top">
                            <time>{timeLabel(visit.DataHora)}</time>
                            <span className={`status-pill compact ${statusClass[eff] || ''}`}>{label}</span>
                          </div>
                          <strong>{visit.NomePaciente || `Idoso #${visit.CodCli}`}</strong>
                          <small>{visit.Bairro || 'Sem bairro'}{isAdmin && visit.Enfermeira ? ` · ${visit.Enfermeira}` : ''}</small>
                        </article>
                      )
                    })
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* VISÃO DIA (LINHA DO TEMPO HORÁRIA) */}
      {viewMode === 'day' && (
        <div className="calendar-day-timeline" aria-label="Linha do tempo do dia">
          {extraHourVisits.length > 0 && (
            <div className="timeline-slot">
              <div className="timeline-hour">Outros</div>
              <div className="timeline-slot-content">
                {extraHourVisits.map(visit => {
                  const eff = getEffectiveVisitStatus(visit.Status, visit.DataHora, now)
                  const overdue = isVisitOverdue(visit.Status, visit.DataHora, now)
                  return (
                    <article key={visit.VisitaId} className={`timeline-visit-card ${statusClass[eff] || ''}`}>
                      <div className="timeline-visit-head">
                        <span className="visit-time-badge">{timeLabel(visit.DataHora)}</span>
                        <button type="button" className="visit-patient-btn" onClick={() => onOpenPatient(visit.CodCli)}>{visit.NomePaciente || `Idoso #${visit.CodCli}`}</button>
                        <span className={`status-pill ${statusClass[eff] || ''}`}>{getVisitStatusLabel(visit.Status, visit.DataHora, now)}</span>
                      </div>
                      <div className="timeline-visit-meta">
                        <span>{visit.Bairro || 'Bairro não informado'} · #{visit.CodCli}{isAdmin && visit.Enfermeira ? ` · ${visit.Enfermeira}` : ''}</span>
                        {overdue && <span className="overdue-inline-note"><AlertTriangle size={13} />Data vencida — regularize abaixo</span>}
                      </div>
                      <div className="timeline-visit-actions">{renderCompactActions(visit)}</div>
                    </article>
                  )
                })}
              </div>
            </div>
          )}

          {dayHours.map(hour => {
            const slotVisits = daySelectedVisits.filter(v => new Date(v.DataHora).getHours() === hour)
            const hourStr = `${String(hour).padStart(2, '0')}:00`
            const slotFuture = selectedDate > today || (selectedDate === today && hour > now.getHours())
            return (
              <div key={hour} className={`timeline-slot ${slotVisits.length ? 'has-visits' : ''}`}>
                <div className="timeline-hour">{hourStr}</div>
                <div className="timeline-slot-content">
                  {slotVisits.length ? (
                    slotVisits.map(visit => {
                      const eff = getEffectiveVisitStatus(visit.Status, visit.DataHora, now)
                      const overdue = isVisitOverdue(visit.Status, visit.DataHora, now)
                      return (
                        <article key={visit.VisitaId} className={`timeline-visit-card ${statusClass[eff] || ''}`}>
                          <div className="timeline-visit-head">
                            <span className="visit-time-badge">{timeLabel(visit.DataHora)}</span>
                            <button type="button" className="visit-patient-btn" onClick={() => onOpenPatient(visit.CodCli)}>{visit.NomePaciente || `Idoso #${visit.CodCli}`}</button>
                            <span className={`status-pill ${statusClass[eff] || ''}`}>{getVisitStatusLabel(visit.Status, visit.DataHora, now)}</span>
                          </div>
                          <div className="timeline-visit-meta">
                            <span>{visit.Bairro || 'Bairro não informado'} · #{visit.CodCli}{isAdmin && visit.Enfermeira ? ` · ${visit.Enfermeira}` : ''}</span>
                            {visit.MotivoStatus && <span className="visit-motivo-inline">Motivo: {visit.MotivoStatus}</span>}
                          </div>
                          {overdue && (
                            <div className="visit-overdue-banner">
                              <AlertTriangle size={14} />
                              <span>Horário vencido. É obrigatório remarcar, marcar como não realizada ou cancelar.</span>
                            </div>
                          )}
                          <div className="timeline-visit-actions">{renderCompactActions(visit)}</div>
                        </article>
                      )
                    })
                  ) : slotFuture ? (
                    <button type="button" className="timeline-free-slot" onClick={() => onAddVisit(selectedDate, hourStr)}>
                      <Plus size={14} />Agendar às {hourStr}
                    </button>
                  ) : (
                    <span className="timeline-empty-slot" />
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* VISÃO LISTA */}
      {viewMode === 'list' && (
        <div className="calendar-list-view" aria-label="Visualização em lista das visitas">
          <div className="calendar-list-filters" role="tablist" aria-label="Filtrar lista por situação">
            {([
              ['all', `Todas (${monthVisits.length})`],
              ['scheduled', `Programadas (${monthVisits.filter(v => ['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO'].includes(v.Status) && !isVisitOverdue(v.Status, v.DataHora, now)).length})`],
              ['overdue', `Fora do horário / Não realizadas (${monthVisits.filter(v => isVisitMissedOrOverdue(v.Status, v.DataHora, now)).length})`],
              ['completed', `Realizadas (${monthVisits.filter(v => v.Status === 'REALIZADA').length})`],
              ['cancelled', `Canceladas (${monthVisits.filter(v => v.Status === 'CANCELADA').length})`],
            ] as const).map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={listFilter === key} className={listFilter === key ? 'active' : ''} onClick={() => setListFilter(key)}>
                {label}
              </button>
            ))}
          </div>

          {!listItems.length ? (
            <div className="empty-state">
              <div className="empty-icon"><CalendarDays size={22} /></div>
              <strong>Nenhuma visita neste filtro</strong>
              <span>Altere o filtro acima ou selecione outro mês para consultar.</span>
            </div>
          ) : (
            <div className="agenda-list-table">
              {listItems.map(visit => {
                const eff = getEffectiveVisitStatus(visit.Status, visit.DataHora, now)
                const overdue = isVisitOverdue(visit.Status, visit.DataHora, now)
                const d = new Date(visit.DataHora)
                return (
                  <article key={visit.VisitaId} className={`agenda-list-row ${overdue ? 'is-overdue' : ''}`}>
                    <div className="agenda-list-date">
                      <strong>{d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}</strong>
                      <span>{timeLabel(visit.DataHora)}</span>
                    </div>
                    <div className="agenda-list-main">
                      <div className="agenda-list-top">
                        <button type="button" className="visit-patient-btn" onClick={() => onOpenPatient(visit.CodCli)}>
                          {visit.NomePaciente || `Idoso #${visit.CodCli}`}
                        </button>
                        <span className={`status-pill ${statusClass[eff] || ''}`}>{getVisitStatusLabel(visit.Status, visit.DataHora, now)}</span>
                      </div>
                      <div className="agenda-list-meta">
                        <span className="neighborhood-badge">{visit.Bairro || 'Bairro não informado'}</span>
                        <span>#{visit.CodCli}</span>
                        {isAdmin && visit.Enfermeira && <span><UserRound size={12} />{visit.Enfermeira}</span>}
                        {visit.MotivoStatus && <span className="visit-motivo-inline">Motivo: {visit.MotivoStatus}</span>}
                      </div>
                      {overdue && (
                        <div className="visit-overdue-banner compact">
                          <AlertTriangle size={13} />
                          <span>Data anterior sem realização — obrigatório remarcar, marcar como não realizada ou cancelar.</span>
                        </div>
                      )}
                    </div>
                    <div className="agenda-list-actions">{renderCompactActions(visit)}</div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      )}

      <div className="calendar-legend">
        <span><i className="calendar-dot pending" />Pendente</span>
        <span><i className="calendar-dot confirmed" />Confirmada</span>
        <span><i className="calendar-dot in-progress" />Em atendimento</span>
        <span><i className="calendar-dot overdue" />Fora do horário / Não realizada</span>
        <span><i className="calendar-dot completed" />Realizada</span>
        <span><i className="calendar-dot cancelled" />Cancelada</span>
        {['month', 'week'].includes(viewMode) && <span className="calendar-help">Arraste uma visita para um dia futuro para remarcar.</span>}
      </div>
    </section>
  )
}
