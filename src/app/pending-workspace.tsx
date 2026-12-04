'use client'

import { useEffect, useState } from 'react'
import { Activity, AlertTriangle, BellRing, CalendarDays, Check, ChevronRight, ClipboardList, Clock3, FileClock, Search, ShieldAlert, X } from 'lucide-react'

export type NotificationKind = 'overdue' | 'client_request' | 'confirmation' | 'evolution' | 'upcoming' | 'careplan' | 'incident' | 'draft' | 'scale'

export type NotificationMotivo = {
  id: string
  type: NotificationKind
  title: string
  detail: string
  dataHora: string
}

export type ClinicalNotification = {
  id: string
  visitId: number
  patientId: number
  nurseId?: number
  patientName: string
  nurseName: string
  dataHora: string
  date: string
  type: NotificationKind
  types?: NotificationKind[]
  motivos?: NotificationMotivo[]
  overdueVisit?: boolean
  title: string
  detail: string
}

const typeMeta: Record<NotificationKind, { label: string; tone: 'danger' | 'amber' | 'brand' | 'teal' | 'blue' }> = {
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

const iconFor = (type: NotificationKind) => {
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
  const [activePopoverId, setActivePopoverId] = useState<string | null>(null)

  useEffect(() => {
    if (!activePopoverId) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActivePopoverId(null)
    }
    const onOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (!target?.closest('.pending-reason-anchor')) {
        setActivePopoverId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onOutside)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onOutside)
    }
  }, [activePopoverId])

  const priority = (type: NotificationKind) => ({ client_request: 0, overdue: 1, incident: 2, evolution: 3, draft: 4, scale: 5, confirmation: 6, careplan: 7, upcoming: 8 }[type])
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
  const itemTypes = (item: ClinicalNotification): NotificationKind[] => (item.types && item.types.length ? item.types : [item.type])

  const matchesKind = (item: ClinicalNotification) => {
    const types = itemTypes(item)
    if (kind === 'all') return true
    if (kind === 'clinical') return types.some(t => ['draft', 'evolution'].includes(t))
    return types.includes(kind as NotificationKind)
  }

  const ordered = items
    .filter(item => {
      const motivosText = (item.motivos || []).map(m => `${m.title} ${m.detail}`).join(' ')
      return matchesKind(item) && normalize(`${item.patientName} ${item.nurseName} ${item.title} ${item.detail} ${motivosText}`).includes(normalize(query))
    })
    .sort((a, b) => priority(a.type) - priority(b.type) || a.date.localeCompare(b.date))

  const clientRequestCount = items.filter(item => itemTypes(item).includes('client_request')).length
  const overdueCount = items.filter(item => itemTypes(item).includes('overdue')).length
  const incidentsCount = items.filter(item => itemTypes(item).includes('incident')).length
  const clinicalCount = items.filter(item => itemTypes(item).some(t => ['draft', 'evolution'].includes(t))).length
  const confirmationsCount = items.filter(item => itemTypes(item).includes('confirmation')).length

  return (
    <section className="pending-workspace">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ROTINA DE CUIDADO</span>
          <h1>Pendências</h1>
          <p>Pendências agrupadas por paciente e visita. Passe o mouse ou clique nos ícones para ver os motivos detalhados.</p>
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
        <div className="panel pending-list-panel pending-list-overflow">
          {ordered.map(item => {
            const motivos: NotificationMotivo[] = item.motivos && item.motivos.length
              ? item.motivos
              : [{ id: item.id, type: item.type, title: item.title, detail: item.detail, dataHora: item.dataHora }]
            const meta = typeMeta[item.type] || typeMeta.confirmation
            const isOverdueCard = item.type === 'overdue' || item.type === 'client_request' || Boolean(item.overdueVisit)
            const popoverOpen = activePopoverId === item.id

            return (
              <article key={item.id} className={`pending-card pending-card-unified ${isOverdueCard ? 'is-overdue' : ''}`}>
                <div className="pending-reason-anchor">
                  <div className="pending-reason-icons" role="group" aria-label="Motivos da pendência">
                    {motivos.map(motivo => {
                      const MIcon = iconFor(motivo.type)
                      const mMeta = typeMeta[motivo.type] || typeMeta.confirmation
                      return (
                        <div key={motivo.id} className="pending-icon-wrap">
                          <button
                            type="button"
                            className={`pending-icon-trigger tone-${mMeta.tone} ${popoverOpen ? 'is-open' : ''}`}
                            aria-label={`${motivo.title}: ${motivo.detail}`}
                            aria-expanded={popoverOpen}
                            onClick={() => setActivePopoverId(current => current === item.id ? null : item.id)}
                          >
                            <MIcon size={18} />
                          </button>
                          <div className="pending-icon-tooltip" role="tooltip">
                            <strong>{motivo.title}</strong>
                            <span>{motivo.detail}</span>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {popoverOpen && (
                    <section className="pending-reason-popover" role="dialog" aria-label={`Detalhes das pendências de ${item.patientName}`}>
                      <header className="pending-popover-head">
                        <div>
                          <strong>{item.patientName}</strong>
                          <small>{motivos.length} {motivos.length === 1 ? 'motivo em aberto' : 'motivos agrupados'}</small>
                        </div>
                        <button type="button" className="icon-button" onClick={() => setActivePopoverId(null)} aria-label="Fechar detalhes">
                          <X size={15} />
                        </button>
                      </header>
                      <div className="pending-popover-list">
                        {motivos.map(motivo => {
                          const MIcon = iconFor(motivo.type)
                          const mMeta = typeMeta[motivo.type] || typeMeta.confirmation
                          return (
                            <div key={motivo.id} className="pending-popover-item">
                              <span className={`pending-popover-icon tone-${mMeta.tone}`}><MIcon size={15} /></span>
                              <div>
                                <div className="pending-popover-item-top">
                                  <strong>{motivo.title}</strong>
                                  <span className={`pending-badge tone-${mMeta.tone}`}>{mMeta.label}</span>
                                </div>
                                <p>{motivo.detail}</p>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                      <footer className="pending-popover-foot">
                        <button type="button" className={isOverdueCard ? 'primary small' : 'secondary small'} onClick={() => { setActivePopoverId(null); onOpen(item) }}>
                          {isOverdueCard ? 'Regularizar na agenda' : 'Abrir registro'}
                          <ChevronRight size={14} />
                        </button>
                      </footer>
                    </section>
                  )}
                </div>

                <div className="pending-card-body">
                  <div className="pending-card-top">
                    <h2>{item.title}</h2>
                    <span className={`pending-badge tone-${isOverdueCard ? 'danger' : meta.tone}`}>{meta.label}</span>
                    {motivos.length > 1 && (
                      <button
                        type="button"
                        className="pending-grouped-pill"
                        onClick={() => setActivePopoverId(current => current === item.id ? null : item.id)}
                        title="Clique para ver todos os motivos agrupados"
                      >
                        +{motivos.length - 1} {motivos.length - 1 === 1 ? 'motivo vinculado' : 'motivos vinculados'}
                      </button>
                    )}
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
