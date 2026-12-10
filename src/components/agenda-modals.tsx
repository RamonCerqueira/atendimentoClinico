'use client'

import React from 'react'
import { AlertTriangle, Check, ChevronRight, ClipboardList, X } from 'lucide-react'
import WhatsAppIcon from '@/app/whatsapp-icon'

export type AgendaModalVisit = {
  VisitaId: number
  CodCli: number
  NomePaciente?: string
  ResponsavelCodCli?: number | null
  ResponsavelNome?: string | null
  DataHora: string
}

export type PhoneModalState<TVisit extends AgendaModalVisit = AgendaModalVisit> = {
  visit: TVisit
  step: 'ask' | 'form'
  target: 'responsavel' | 'paciente'
  value: string
  saving: boolean
}

export type RegularizeModalState<TVisit extends AgendaModalVisit = AgendaModalVisit> = {
  visit: TVisit
  status: 'NAO_REALIZADA' | 'CANCELADA'
}

export type CompletedSummaryState = {
  text: string
  phoneWa?: string | null
  phoneDisplay?: string | null
  recipientName?: string | null
}

const quickRegularizeReasons = [
  'Paciente ou familiar ausente',
  'Indisponibilidade da enfermeira',
  'Solicitação da família',
  'Paciente hospitalizado',
  'Horário expirado sem atendimento',
]

export function AgendaModals<TVisit extends AgendaModalVisit>({
  phoneModal,
  setPhoneModal,
  onSaveMissingPhone,
  regularizeModal,
  setRegularizeModal,
  regularizeMotivo,
  setRegularizeMotivo,
  regularizing,
  onSubmitRegularization,
  completedSummary,
  setCompletedSummary,
  summaryCopied,
  onCopyCompletedSummary,
  error,
}: {
  phoneModal: PhoneModalState<TVisit> | null
  setPhoneModal: React.Dispatch<React.SetStateAction<PhoneModalState<TVisit> | null>>
  onSaveMissingPhone: (event: React.FormEvent) => void
  regularizeModal: RegularizeModalState<TVisit> | null
  setRegularizeModal: React.Dispatch<React.SetStateAction<RegularizeModalState<TVisit> | null>>
  regularizeMotivo: string
  setRegularizeMotivo: React.Dispatch<React.SetStateAction<string>>
  regularizing: boolean
  onSubmitRegularization: (event: React.FormEvent) => void
  completedSummary: CompletedSummaryState | null
  setCompletedSummary: React.Dispatch<React.SetStateAction<CompletedSummaryState | null>>
  summaryCopied: boolean
  onCopyCompletedSummary: () => void
  error: string
}) {
  return (
    <>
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
              <form onSubmit={onSaveMissingPhone} className="access-modal-form">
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
            <form onSubmit={onSubmitRegularization} className="access-modal-form">
              {error && <div className="alert error" role="alert"><AlertTriangle size={15} /><span>{error}</span></div>}
              <div className="regularize-quick-reasons">
                <span>Motivos rápidos (opcional)</span>
                <div>
                  {quickRegularizeReasons.map(reason => (
                    <button
                      type="button"
                      key={reason}
                      className={`regularize-chip ${regularizeMotivo === reason ? 'active' : ''}`}
                      onClick={() => setRegularizeMotivo(reason)}
                    >
                      {reason}
                    </button>
                  ))}
                </div>
              </div>
              <label className="input-field">
                <span>Observação / motivo (opcional)</span>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={regularizeMotivo}
                  onChange={e => setRegularizeMotivo(e.target.value)}
                  placeholder="Descreva o motivo para constar no histórico e na auditoria."
                />
              </label>
              <div className="modal-footer">
                <button type="button" className="secondary" disabled={regularizing} onClick={() => setRegularizeModal(null)}>Voltar</button>
                <button type="submit" className="primary" disabled={regularizing}>
                  <Check size={16} />{regularizing ? 'Salvando…' : regularizeModal.status === 'NAO_REALIZADA' ? 'Confirmar não realizada' : 'Confirmar cancelamento'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {completedSummary && (
        <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setCompletedSummary(null) }}>
          <section className="summary-modal" role="dialog" aria-modal="true" aria-labelledby="summary-title">
            <div className="modal-header">
              <div>
                <span className="eyebrow">VISITA CONCLUÍDA</span>
                <h2 id="summary-title">Resumo para compartilhar</h2>
                <p>{completedSummary.phoneWa ? `Destinatário preenchido automaticamente: ${completedSummary.recipientName || 'Responsável'} (${completedSummary.phoneDisplay || completedSummary.phoneWa}).` : 'Nenhum telefone WhatsApp encontrado no cadastro — confira o contato antes de enviar.'}</p>
              </div>
              <button className="icon-button" onClick={() => setCompletedSummary(null)} aria-label="Fechar resumo"><X size={19} /></button>
            </div>
            <pre className="summary-preview">{completedSummary.text}</pre>
            <div className="modal-footer">
              <button type="button" className="secondary" onClick={() => setCompletedSummary(null)}>Fechar</button>
              <button type="button" className="secondary" onClick={onCopyCompletedSummary}>
                {summaryCopied ? <Check size={16} /> : <ClipboardList size={16} />}
                {summaryCopied ? 'Copiado' : 'Copiar resumo'}
              </button>
              <a className="primary" href={`https://wa.me/${completedSummary.phoneWa || ''}?text=${encodeURIComponent(completedSummary.text)}`} target="_blank" rel="noreferrer">
                <WhatsAppIcon size={15} />
                {completedSummary.phoneWa ? 'Enviar no WhatsApp' : 'Abrir WhatsApp'}
                <ChevronRight size={16} />
              </a>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
