'use client'

import { useState } from 'react'
import { Activity, AlertTriangle, BellRing, CalendarDays, Check, ChevronRight, ClipboardList, Clock3, FileClock, Search, ShieldAlert, X } from 'lucide-react'

export type ClinicalNotification = {
  id: string
  visitId: number
  patientId: number
  patientName: string
  nurseName: string
  dataHora: string
  date: string
  type: 'overdue' | 'client_request' | 'confirmation' | 'evolution' | 'upcoming' | 'careplan' | 'incident' | 'draft' | 'scale'
  overdueVisit?: boolean
  title: string
  detail: string
}

const typeMeta: Record<ClinicalNotification['type'], { label: string; tone: 'danger' | 'amber' | 'brand' | 'teal' | 'blue' }> = {
  overdue: { label: 'Fora do horário', tone: 'danger' },
  client_request: { label: 'Retorno do cliente', tone: 'danger' },
  incident: { label: 'Intercorrência', tone: 'danger' },
  evolution: { label: 'Evolução', tone: 'brand' },
  draft: { label: 'Rascunho', tone: 'amber' },
  scale: { label: 'Escala', tone: 'amber' },
  confirmation: { label: 'Confirmação', tone: 'blue' },
  careplan: { label: 'Plano de cuidado', tone: 'teal' },
  upcoming: { label: 'Próxima visita', tone: 'teal' },
}

const filterOptions = [
  { key: 'all', label: 'Todos' },
  { key: 'client_request', label: 'Retorno do cliente' },
  { key: 'overdue', label: 'Fora do horário' },
  { key: 'incident', label: 'Intercorrências' },
  { key: 'evolution', label: 'Evoluções' },
  { key: 'draft', label: 'Rascunhos' },
  { key: 'confirmation', label: 'Confirmações' },
  { key: 'careplan', label: 'Planos de cuidado' },
  { key: 'scale', label: 'Escalas' },
  { key: 'upcoming', label: 'Próximas visitas' },
] as const

const iconFor = (type: ClinicalNotification['type']) => {
  if (type === 'overdue') return Clock3
  if (type === 'client_request') return BellRing
  if (type === 'incident') return ShieldAlert
  if (type === 'draft' || type === 'evolution') return FileClock
  if (type === 'scale') return AlertTriangle
  if (type === 'careplan') return ClipboardList
  if (type === 'upcoming') return CalendarDays
  return Activity
}

export default function PendingWorkspace({ items, isAdmin, onOpen }: {
  items: ClinicalNotification[]
  isAdmin: boolean
  onOpen: (item: ClinicalNotification) => void
}) {
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('all')
  const priority = (type: ClinicalNotification['type']) => ({ client_request: 0, overdue: 1, incident: 2, evolution: 3, draft: 4, scale: 5, confirmation: 6, careplan: 7, upcoming: 8 }[type])
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
  const matchesKind = (item: ClinicalNotification) => {
    if (kind === 'all') return true
    if (kind === 'clinical') return ['draft', 'evolution'].includes(item.type)
    return kind === item.type
  }
  const ordered = items
    .filter(item => matchesKind(item) && normalize(`${item.patientName} ${item.nurseName} ${item.title} ${item.detail}`).includes(normalize(query)))
    .sort((a, b) => priority(a.type) - priority(b.type) || a.date.localeCompare(b.date))

  const clientRequestCount = items.filter(item => item.type === 'client_request').length
  const overdueCount = items.filter(item => item.type === 'overdue').length
  const incidentsCount = items.filter(item => item.type === 'incident').length
  const clinicalCount = items.filter(item => ['draft', 'evolution'].includes(item.type)).length
  const confirmationsCount = items.filter(item => item.type === 'confirmation').length

  return (
    <section className="pending-workspace">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ROTINA DE CUIDADO</span>
          <h1>Pendências</h1>
          <p>Acompanhe visitas fora do horário, registros pendentes e revisões que precisam de ação.</p>
        </div>
        <span className="report-count">
          <BellRing size={15} />
          {ordered.length} em aberto
        </span>
      </div>

      <div className="pending-kpi-bar cols-5" role="group" aria-label="Resumo por tipo de pendência">
        <button type="button" className={`pending-kpi-card ${kind === 'all' ? 'active' : ''}`} onClick={() => setKind('all')}>
          <span className="kpi-dot kpi-neutral" />
          <div>
            <small>Em aberto</small>
            <strong>{items.length}</strong>
          </div>
        </button>
        <button type="button" className={`pending-kpi-card ${kind === 'overdue' ? 'active' : ''} ${overdueCount > 0 ? 'is-alert' : ''}`} onClick={() => setKind('overdue')}>
          <span className="kpi-dot kpi-danger" />
          <div>
            <small>Fora do horário</small>
            <strong>{overdueCount}</strong>
          </div>
        </button>
        <button type="button" className={`pending-kpi-card ${kind === 'incident' ? 'active' : ''}`} onClick={() => setKind('incident')}>
          <span className="kpi-dot kpi-brand" />
          <div>
            <small>Intercorrências</small>
            <strong>{incidentsCount}</strong>
          </div>
        </button>
        <button type="button" className={`pending-kpi-card ${kind === 'clinical' ? 'active' : ''}`} onClick={() => setKind('clinical')}>
          <span className="kpi-dot kpi-amber" />
          <div>
            <small>Registros clínicos</small>
            <strong>{clinicalCount}</strong>
          </div>
        </button>
        <button type="button" className={`pending-kpi-card ${kind === 'confirmation' ? 'active' : ''}`} onClick={() => setKind('confirmation')}>
          <span className="kpi-dot kpi-teal" />
          <div>
            <small>Confirmações</small>
            <strong>{confirmationsCount}</strong>
          </div>
        </button>
      </div>

      <div className="panel pending-toolbar-panel">
        <div className="pending-search-row">
          <div className="pending-search-box">
            <Search size={16} aria-hidden="true" />
            <input
              aria-label="Buscar pendências"
              placeholder="Buscar paciente, profissional ou pendência"
              value={query}
              onChange={event => setQuery(event.target.value)}
            />
            {query && (
              <button type="button" className="pending-clear-btn" onClick={() => setQuery('')} aria-label="Limpar busca">
                <X size={15} />
              </button>
            )}
          </div>
          {(query || kind !== 'all') && (
            <button type="button" className="text-action" onClick={() => { setQuery(''); setKind('all') }}>
              Limpar filtros
            </button>
          )}
        </div>
        <div className="pending-type-pills" role="tablist" aria-label="Filtrar tipo de pendência">
          {filterOptions.map(option => (
            <button
              key={option.key}
              type="button"
              role="tab"
              aria-selected={kind === option.key}
              className={kind === option.key ? 'active' : ''}
              onClick={() => setKind(option.key)}
            >
              {option.label}
              {option.key === 'overdue' && overdueCount > 0 ? ` (${overdueCount})` : ''}
              {option.key === 'client_request' && clientRequestCount > 0 ? ` (${clientRequestCount})` : ''}
            </button>
          ))}
        </div>
      </div>

      {ordered.length ? (
        <div className="panel pending-list-panel">
          {ordered.map(item => {
            const Icon = iconFor(item.type)
            const meta = typeMeta[item.type]
            const isOverdueCard = item.type === 'overdue' || item.type === 'client_request' || Boolean(item.overdueVisit)
            return (
              <article key={item.id} className={`pending-card ${isOverdueCard ? 'is-overdue' : ''}`}>
                <div className={`pending-card-icon tone-${isOverdueCard ? 'danger' : meta.tone}`}>
                  <Icon size={19} />
                </div>
                <div className="pending-card-body">
                  <div className="pending-card-top">
                    <h2>{item.title}</h2>
                    <span className={`pending-badge tone-${isOverdueCard ? 'danger' : meta.tone}`}>{item.overdueVisit ? 'Visita vencida' : meta.label}</span>
                  </div>
                  <p className="pending-card-patient">
                    {item.patientName}
                    {isAdmin && item.nurseName ? ` · ${item.nurseName}` : ''}
                  </p>
                  <p className="pending-card-detail">{item.detail}</p>
                </div>
                <div className="pending-card-actions">
                  <time>{new Date(item.dataHora).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>
                  <button type="button" className={isOverdueCard ? 'primary small' : 'secondary small'} onClick={() => onOpen(item)}>
                    {isOverdueCard ? 'Regularizar' : 'Abrir'}
                    <ChevronRight size={15} />
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="panel pending-empty-state" role="status">
          <div className="pending-empty-icon">
            <Check size={22} />
          </div>
          <h2>{items.length ? 'Nenhum resultado neste filtro' : 'Tudo em dia'}</h2>
          <p>{items.length ? 'Ajuste a busca ou selecione outra categoria acima.' : 'Não há pendências para acompanhar agora.'}</p>
        </div>
      )}

      {isAdmin && (
        <p className="pending-admin-note">
          <AlertTriangle size={15} />
          <span>A lista administrativa consolida itens das enfermeiras habilitadas. Os registros clínicos permanecem vinculados ao profissional responsável.</span>
        </p>
      )}
    </section>
  )
}
