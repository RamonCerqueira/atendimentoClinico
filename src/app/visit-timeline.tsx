'use client'

import { useRef, useState } from 'react'
import { CalendarDays, ChevronRight, MapPin, Pencil, Plus, WifiOff, X } from 'lucide-react'
import { useDialogAccessibility } from './use-dialog-accessibility'

export type ClinicVisit = { VisitaId: number; CodCli: number; NomePaciente?: string; Endereco?: string; Bairro?: string; Cidade?: string; DataHora: string; Status: string; Enfermeira?: string; EnfermeiraCodUsu?: number; IniciadoEm?: string | null; FinalizadoEm?: string | null }
const statusLabels: Record<string, string> = { PENDENTE: 'Aguardando confirmação', CONFIRMADA: 'Confirmada', EM_ATENDIMENTO: 'Em atendimento', CANCELADA: 'Cancelada', REALIZADA: 'Realizada' }

export default function VisitTimeline({ visits, date, loading, error, isAdmin, onRetry, onAdd, onOpen, onStart, onReschedule, onUpdate }: {
  visits: ClinicVisit[]; date: string; loading: boolean; error: string; isAdmin: boolean
  onRetry: () => void; onAdd: () => void; onOpen: (patientId: number, visitId?: number) => void
  onStart: (visitId: number) => void; onReschedule: (visit: ClinicVisit) => void
  onUpdate: (visitId: number, status: string) => Promise<void>
}) {
  const [cancelVisit, setCancelVisit] = useState<ClinicVisit | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const dialogRef = useRef<HTMLElement>(null)
  useDialogAccessibility(Boolean(cancelVisit), dialogRef)
  return <section className="panel agenda-panel" aria-label="Visitas do dia">
    <div className="panel-heading"><div><h2>Visitas do dia</h2><p>{new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}</p></div><button type="button" className="secondary small" onClick={onAdd}><Plus size={16} />Nova visita</button></div>
    {loading ? <div className="empty-state" role="status"><span className="spinner" />Carregando visitas…</div> : error ? <div className="empty-state" role="alert"><div className="empty-icon"><WifiOff size={22} /></div><strong>Agenda indisponível</strong><span>{error}</span><button type="button" className="text-action" onClick={onRetry}>Tentar novamente<ChevronRight size={15} /></button></div> : !visits.length ? <div className="empty-state"><div className="empty-icon"><CalendarDays size={24} /></div><strong>Dia livre para cuidar</strong><span>Nenhuma visita encontrada para este dia e filtros.</span><button type="button" className="text-action" onClick={onAdd}>Agendar uma visita<ChevronRight size={15} /></button></div> : <div className="visit-list">{visits.slice().sort((a, b) => +new Date(a.DataHora) - +new Date(b.DataHora)).map(visit => {
      const address = [visit.Endereco, visit.Bairro, visit.Cidade].filter(Boolean).join(', ')
      return <article className="visit-row" key={visit.VisitaId}>
        <div className="visit-time"><strong>{new Date(visit.DataHora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</strong><span>{visit.Status === 'REALIZADA' ? 'Atendida' : 'Visita'}</span></div>
        <div className="timeline-rail" aria-hidden="true"><span className={`rail-dot ${visit.Status.toLowerCase()}`} /></div>
        <div className="visit-main"><button type="button" className="patient-link" onClick={() => onOpen(visit.CodCli)}>{visit.NomePaciente || `Paciente ${visit.CodCli}`}<ChevronRight size={16} /></button><span className="visit-sub"><small className="neighborhood-badge">{visit.Bairro || 'Bairro não informado'}</small> · #{visit.CodCli}{isAdmin && visit.Enfermeira ? ` · ${visit.Enfermeira}` : ''}</span><span className={`status-pill ${visit.Status.toLowerCase()}`}>{statusLabels[visit.Status] || visit.Status}</span>{address && <span className="directions-links"><a href={`https://www.google.com/maps/dir/?api=1&travelmode=driving&dir_action=navigate&destination=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer"><MapPin size={14} />Google Maps</a><a href={`https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes`} target="_blank" rel="noreferrer"><MapPin size={14} />Waze</a></span>}</div>
        <div className="visit-actions">{visit.Status === 'PENDENTE' && <button type="button" className="secondary small" onClick={() => void onUpdate(visit.VisitaId, 'CONFIRMADA')}>Confirmar</button>}{visit.Status === 'CONFIRMADA' && <button type="button" className="primary small" onClick={() => onStart(visit.VisitaId)}>Iniciar atendimento</button>}{visit.Status === 'EM_ATENDIMENTO' && <button type="button" className="primary small" onClick={() => onOpen(visit.CodCli, visit.VisitaId)}>Registrar evolução</button>}{['PENDENTE', 'CONFIRMADA'].includes(visit.Status) && <button type="button" className="secondary small" onClick={() => onReschedule(visit)}><Pencil size={13} />Remarcar</button>}{visit.Status === 'PENDENTE' && <button type="button" className="icon-button" aria-label={`Cancelar visita de ${visit.NomePaciente || visit.CodCli}`} onClick={() => setCancelVisit(visit)}><X size={17} /></button>}{visit.Status === 'REALIZADA' && <button type="button" className="secondary small" onClick={() => onOpen(visit.CodCli)}>Ver prontuário</button>}</div>
      </article>
    })}</div>}
    {cancelVisit && <div className="modal-backdrop" onKeyDown={event => { if (event.key === 'Escape' && !cancelling) setCancelVisit(null) }}><section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="cancel-visit-title" className="summary-modal"><div className="modal-header"><h2 id="cancel-visit-title">Cancelar esta visita?</h2><p>{cancelVisit.NomePaciente || `Paciente ${cancelVisit.CodCli}`} · {new Date(cancelVisit.DataHora).toLocaleString('pt-BR')}</p><p>O cancelamento será registrado na agenda.</p></div><div className="modal-footer"><button type="button" className="secondary" disabled={cancelling} onClick={() => setCancelVisit(null)}>Manter visita</button><button type="button" className="primary" disabled={cancelling} onClick={async () => { setCancelling(true); try { await onUpdate(cancelVisit.VisitaId, 'CANCELADA'); setCancelVisit(null) } finally { setCancelling(false) } }}>{cancelling ? 'Cancelando…' : 'Confirmar cancelamento'}</button></div></section></div>}
  </section>
}
