'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { AlertTriangle, CalendarDays, CalendarPlus, CheckCircle2, Clock3, HeartHandshake, PhoneCall, Stethoscope, XCircle } from 'lucide-react'
import WhatsAppIcon from '@/app/whatsapp-icon'

type PublicVisit = {
  paciente: string
  responsavel: string | null
  enfermeira: string
  dataHora: string
  status: string
  statusEfetivo: string
  statusLabel: string
  overdue: boolean
  respostaCliente: string | null
  respostaClienteEm: string | null
  motivoStatus: string | null
  canConfirm: boolean
  canReject: boolean
  canRequestChange: boolean
  whatsappCentral?: string | null
  duracaoCalendarioMinutos?: number | null
}

const rejectReasons = [
  'Prefiro remarcar para outro dia/horário',
  'Não estaremos em casa neste horário',
  'Paciente indisponível no momento',
  'Outro motivo',
]

const CENTRAL_WHATSAPP = String(process.env.NEXT_PUBLIC_CUIDA_AMOR_WHATSAPP || '').replace(/\D/g, '')

function formatIcsUtc(date: Date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

function downloadVisitCalendarIcs(visit: PublicVisit) {
  const start = new Date(visit.dataHora)
  if (Number.isNaN(start.getTime())) return
  const durationMinutes = Math.max(15, Math.min(240, Number(visit.duracaoCalendarioMinutos || 60)))
  const end = new Date(start.getTime() + durationMinutes * 60 * 1000)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Cuida e Amor//Atendimento Clinico//PT-BR',
    'BEGIN:VEVENT',
    `DTSTART:${formatIcsUtc(start)}`,
    `DTEND:${formatIcsUtc(end)}`,
    `SUMMARY:Visita clínica Cuida e Amor — ${visit.paciente}`,
    `DESCRIPTION:Visita de enfermagem com ${visit.enfermeira} para ${visit.paciente}.`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `visita-cuida-e-amor-${start.toISOString().slice(0, 10)}.ics`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function ConfirmVisitPublicPage() {
  const params = useParams<{ token: string }>()
  const token = String(params?.token || '')
  const [visit, setVisit] = useState<PublicVisit | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<'idle' | 'reject' | 'request_change'>('idle')
  const [motivo, setMotivo] = useState('')

  const load = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/public/visitas/${encodeURIComponent(token)}`, { cache: 'no-store' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.sucesso) {
        throw new Error(data.mensagem || 'Agendamento não encontrado.')
      }
      setVisit(data.visita)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível carregar este agendamento.')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => { void load() }, [load])

  async function sendAction(acao: 'confirmar' | 'rejeitar' | 'solicitar_alteracao') {
    setBusy(true)
    setError('')
    setFeedback('')
    try {
      const response = await fetch(`/api/public/visitas/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao, motivo: motivo.trim() || undefined }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.sucesso) {
        throw new Error(data.mensagem || 'Não foi possível registrar sua resposta.')
      }
      setFeedback(data.mensagem || 'Resposta registrada com sucesso.')
      setMode('idle')
      setMotivo('')
      await load()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível registrar sua resposta.')
    } finally {
      setBusy(false)
    }
  }

  const visitDate = visit ? new Date(visit.dataHora) : null
  const activeCentralWa = String(visit?.whatsappCentral || CENTRAL_WHATSAPP || '').replace(/\D/g, '')
  const centralWhatsAppUrl = activeCentralWa
    ? `https://wa.me/${activeCentralWa}?text=${encodeURIComponent(
      visit
        ? `Olá, equipe Cuida e Amor! Gostaria de falar sobre a visita clínica de ${visit.paciente} (${visitDate?.toLocaleDateString('pt-BR')} às ${visitDate?.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}).`
        : 'Olá, equipe Cuida e Amor! Preciso de ajuda com um agendamento de visita clínica.',
    )}`
    : ''

  return (
    <main className="public-confirm-shell">
      <section className="public-confirm-card">
        <header className="public-confirm-brand">
          <div className="public-confirm-logo-box">
            <img src="/logo01.svg" alt="Cuida e Amor" />
          </div>
          <div>
            <span className="eyebrow">CONFIRMAÇÃO DE VISITA</span>
            <h1>Cuida e Amor</h1>
          </div>
        </header>

        {loading ? (
          <div className="public-confirm-state">
            <span className="spinner" />
            <p>Carregando detalhes do agendamento…</p>
          </div>
        ) : error && !visit ? (
          <div className="public-confirm-state is-error" role="alert">
            <AlertTriangle size={28} />
            <h2>Link indisponível</h2>
            <p>{error}</p>
            <small>Em caso de dúvida, entre em contato com a equipe da Cuida e Amor.</small>
            {centralWhatsAppUrl && (
              <a className="public-btn-contact-wa" href={centralWhatsAppUrl} target="_blank" rel="noopener noreferrer">
                <WhatsAppIcon size={17} />Falar com a Cuida e Amor
              </a>
            )}
          </div>
        ) : visit ? (
          <>
            <div className="public-visit-summary">
              <div className="public-visit-greeting">
                <HeartHandshake size={18} />
                <span>
                  {visit.responsavel ? `Olá, ${visit.responsavel.split(/\s+/)[0]}! ` : 'Olá! '}
                  Confira os dados da visita clínica programada:
                </span>
              </div>

              <div className="public-visit-details">
                <div>
                  <small>PACIENTE</small>
                  <strong>{visit.paciente}</strong>
                </div>
                <div className="public-visit-grid">
                  <div>
                    <small><CalendarDays size={12} /> DATA</small>
                    <strong>{visitDate?.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'long', year: 'numeric' })}</strong>
                  </div>
                  <div>
                    <small><Clock3 size={12} /> HORÁRIO</small>
                    <strong>{visitDate?.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</strong>
                  </div>
                </div>
                <div>
                  <small><Stethoscope size={12} /> PROFISSIONAL RESPONSÁVEL</small>
                  <strong>{visit.enfermeira}</strong>
                </div>
              </div>
            </div>

            {error && <div className="public-banner is-error" role="alert"><AlertTriangle size={16} /><span>{error}</span></div>}
            {feedback && <div className="public-banner is-success" role="status"><CheckCircle2 size={16} /><span>{feedback}</span></div>}

            {/* Estado 1: Aguardando confirmação */}
            {visit.canConfirm && mode === 'idle' && (
              <div className="public-actions-block">
                <p className="public-actions-prompt">Você poderá receber nossa enfermeira neste dia e horário?</p>
                <button type="button" className="public-btn-confirm" disabled={busy} onClick={() => void sendAction('confirmar')}>
                  <CheckCircle2 size={19} />
                  {busy ? 'Confirmando…' : 'Confirmar visita'}
                </button>
                <button type="button" className="public-btn-reject" disabled={busy} onClick={() => { setMode('reject'); setMotivo('') }}>
                  <XCircle size={18} />
                  Não poderei receber
                </button>
              </div>
            )}

            {/* Fluxo: Rejeitar visita pendente */}
            {visit.canReject && mode === 'reject' && (
              <form className="public-reason-form" onSubmit={e => { e.preventDefault(); void sendAction('rejeitar') }}>
                <h3>Informar indisponibilidade</h3>
                <p>Selecione um motivo (opcional) para avisar nossa equipe:</p>
                <div className="public-reason-chips">
                  {rejectReasons.map(item => (
                    <button key={item} type="button" className={`regularize-chip ${motivo === item ? 'active' : ''}`} onClick={() => setMotivo(item)}>
                      {item}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={motivo}
                  onChange={e => setMotivo(e.target.value)}
                  placeholder="Se desejar, informe um melhor dia/horário ou observação."
                />
                <div className="public-reason-actions">
                  <button type="button" className="secondary" onClick={() => setMode('idle')} disabled={busy}>Voltar</button>
                  <button type="submit" className="public-btn-reject-solid" disabled={busy}>
                    {busy ? 'Enviando…' : 'Confirmar recusa'}
                  </button>
                </div>
              </form>
            )}

            {/* Estado 2: Confirmada (sem solicitação de alteração) */}
            {visit.status === 'CONFIRMADA' && !visit.overdue && visit.respostaCliente !== 'SOLICITOU_ALTERACAO' && mode === 'idle' && (
              <div className="public-status-box is-confirmed">
                <CheckCircle2 size={28} />
                <h2>Visita confirmada!</h2>
                <p>Obrigado pelo retorno. Nossa equipe de enfermagem estará no horário combinado.</p>
                <button type="button" className="public-btn-calendar" onClick={() => downloadVisitCalendarIcs(visit)}>
                  <CalendarPlus size={16} />Adicionar à minha agenda
                </button>
                {visit.canRequestChange && (
                  <button type="button" className="public-link-change" onClick={() => { setMode('request_change'); setMotivo('') }}>
                    Precisa reagendar ou cancelar?
                  </button>
                )}
              </div>
            )}

            {/* Fluxo: Solicitar remarcação/cancelamento após confirmada (SEM ação automática!) */}
            {visit.canRequestChange && mode === 'request_change' && (
              <form className="public-reason-form" onSubmit={e => { e.preventDefault(); void sendAction('solicitar_alteracao') }}>
                <h3>Solicitar remarcação ou cancelamento</h3>
                <div className="public-contact-notice">
                  <PhoneCall size={16} />
                  <span>
                    Ao enviar, nossa equipe receberá um alerta de solicitação. <strong>O agendamento não é alterado automaticamente</strong> — entre em contato com a <strong>Cuida e Amor</strong> para alinharmos o cancelamento ou o novo horário.
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={motivo}
                  onChange={e => setMotivo(e.target.value)}
                  placeholder="Informe o motivo ou a sugestão de novo horário (opcional)."
                />
                <div className="public-reason-actions">
                  <button type="button" className="secondary" onClick={() => setMode('idle')} disabled={busy}>Voltar</button>
                  <button type="submit" className="public-btn-warn-solid" disabled={busy}>
                    {busy ? 'Enviando…' : 'Enviar solicitação à equipe'}
                  </button>
                </div>
              </form>
            )}

            {/* Estado 3: Solicitação de alteração já enviada */}
            {visit.status === 'CONFIRMADA' && !visit.overdue && visit.respostaCliente === 'SOLICITOU_ALTERACAO' && (
              <div className="public-status-box is-warning">
                <PhoneCall size={28} />
                <h2>Solicitação registrada</h2>
                <p>A equipe da <strong>Cuida e Amor</strong> já recebeu o alerta de pedido de remarcação/cancelamento.</p>
                <p>Por favor, <strong>entre em contato com a Cuida e Amor</strong> para confirmarmos o cancelamento ou definirmos o novo horário.</p>
                {visit.motivoStatus && <small className="public-reason-saved">Observação enviada: {visit.motivoStatus}</small>}
                {centralWhatsAppUrl && (
                  <a className="public-btn-contact-wa" href={centralWhatsAppUrl} target="_blank" rel="noopener noreferrer">
                    <WhatsAppIcon size={17} />Falar com a Cuida e Amor no WhatsApp
                  </a>
                )}
              </div>
            )}

            {/* Estado 4: Cancelada / Recusada */}
            {visit.status === 'CANCELADA' && (
              <div className="public-status-box is-cancelled">
                <XCircle size={28} />
                <h2>{visit.respostaCliente === 'REJEITADA' ? 'Agendamento recusado' : 'Visita cancelada'}</h2>
                <p>Este agendamento foi cancelado. Entre em contato com a <strong>Cuida e Amor</strong> caso deseje combinar uma nova data.</p>
                {visit.motivoStatus && <small className="public-reason-saved">Motivo: {visit.motivoStatus}</small>}
                {centralWhatsAppUrl && (
                  <a className="public-btn-contact-wa" href={centralWhatsAppUrl} target="_blank" rel="noopener noreferrer">
                    <WhatsAppIcon size={17} />Falar com a Cuida e Amor
                  </a>
                )}
              </div>
            )}

            {/* Estado 5: Realizada / Em atendimento / Vencida / Não realizada */}
            {(visit.status === 'REALIZADA' || visit.status === 'EM_ATENDIMENTO' || visit.status === 'NAO_REALIZADA' || visit.overdue) && visit.status !== 'CANCELADA' && (
              <div className={`public-status-box ${visit.status === 'REALIZADA' ? 'is-confirmed' : 'is-neutral'}`}>
                {visit.status === 'REALIZADA' ? <CheckCircle2 size={28} /> : <Clock3 size={28} />}
                <h2>{visit.statusLabel}</h2>
                <p>
                  {visit.status === 'REALIZADA'
                    ? 'Esta visita clínica já foi concluída pela nossa equipe.'
                    : visit.status === 'EM_ATENDIMENTO'
                      ? 'Nossa enfermeira já está em atendimento.'
                      : 'Este agendamento não está mais aberto para confirmação. Entre em contato com a Cuida e Amor para reagendar.'}
                </p>
                {visit.status !== 'REALIZADA' && visit.status !== 'EM_ATENDIMENTO' && centralWhatsAppUrl && (
                  <a className="public-btn-contact-wa" href={centralWhatsAppUrl} target="_blank" rel="noopener noreferrer">
                    <WhatsAppIcon size={17} />Falar com a Cuida e Amor
                  </a>
                )}
              </div>
            )}
          </>
        ) : null}

        <footer className="public-confirm-footer">
          <span>Cuida e Amor · Cuidado que conecta</span>
        </footer>
      </section>
    </main>
  )
}
