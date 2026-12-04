'use client'

import { useState } from 'react'
import { Check, PauseCircle, Pill, Plus, RotateCcw, X } from 'lucide-react'

export type LegacyMedication = {
  MedicamentoId: number
  Nome?: string | null
  Dose?: string | null
  Horarios?: string | null
  Motivo?: string | null
}

export type ClinicalMedication = {
  MedicamentoClinicoId: number
  CodCli: number
  Nome: string
  Dose?: string | null
  Via?: string | null
  Horarios?: string | null
  Motivo?: string | null
  Status: 'ATIVO' | 'SUSPENSO' | 'AJUSTADO'
  Observacao?: string | null
  Enfermeira?: string | null
  AtualizadoEm: string
}

export default function ClinicalMedicationsPanel({
  patientId,
  legacyMeds,
  clinicalMeds,
  onChanged,
}: {
  patientId: number
  legacyMeds: LegacyMedication[]
  clinicalMeds: ClinicalMedication[]
  onChanged: () => void | Promise<void>
}) {
  const [showForm, setShowForm] = useState(false)
  const [nome, setNome] = useState('')
  const [dose, setDose] = useState('')
  const [via, setVia] = useState('Oral')
  const [horarios, setHorarios] = useState('')
  const [motivo, setMotivo] = useState('')
  const [observacao, setObservacao] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function addMedication(event: React.FormEvent) {
    event.preventDefault()
    if (!nome.trim()) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const res = await fetch(`/api/atendimento-clinico/pacientes/${patientId}/medicamentos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome, dose, via, horarios, motivo, observacao }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.mensagem || 'Não foi possível salvar o medicamento.')
      setNome(''); setDose(''); setHorarios(''); setMotivo(''); setObservacao('')
      setShowForm(false)
      setNotice('Medicamento registrado na reconciliação clínica.')
      await onChanged()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível salvar o medicamento.')
    } finally {
      setSaving(false)
    }
  }

  async function toggleStatus(med: ClinicalMedication, nextStatus: 'ATIVO' | 'SUSPENSO' | 'AJUSTADO') {
    const obs = nextStatus === 'SUSPENSO'
      ? window.prompt(`Motivo da suspensão de ${med.Nome} (ex.: suspensão médica):`, med.Observacao || '')
      : undefined
    if (obs === null) return
    setError('')
    setNotice('')
    try {
      const res = await fetch(`/api/atendimento-clinico/pacientes/${patientId}/medicamentos`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          medicamentoClinicoId: med.MedicamentoClinicoId,
          status: nextStatus,
          observacao: obs !== undefined ? obs : undefined,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.mensagem || 'Não foi possível atualizar o medicamento.')
      setNotice(`${med.Nome} atualizado para ${nextStatus.toLowerCase()}.`)
      await onChanged()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível atualizar o medicamento.')
    }
  }

  return (
    <section className="panel clinical-meds-panel">
      <div className="panel-heading">
        <div>
          <h2><Pill size={18} /> Reconciliação medicamentosa</h2>
          <p>Controle ativo pela enfermagem em campo somado à ficha de anamnese do SoftCare.</p>
        </div>
        <button type="button" className={showForm ? 'secondary small' : 'primary small'} onClick={() => setShowForm(v => !v)}>
          {showForm ? <><X size={15} />Fechar</> : <><Plus size={15} />Novo medicamento</>}
        </button>
      </div>

      {error && <div className="alert error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      {notice && <div className="alert success" role="status" style={{ marginBottom: 12 }}>{notice}</div>}

      {showForm && (
        <form onSubmit={addMedication} className="attachment-upload-form">
          <div className="attachment-form-grid">
            <label className="input-field">
              <span>Medicamento *</span>
              <input value={nome} onChange={e => setNome(e.target.value)} maxLength={160} placeholder="Ex.: Losartana potássica" required />
            </label>
            <label className="input-field">
              <span>Dose</span>
              <input value={dose} onChange={e => setDose(e.target.value)} maxLength={80} placeholder="Ex.: 50 mg" />
            </label>
            <label className="input-field">
              <span>Via</span>
              <select value={via} onChange={e => setVia(e.target.value)}>
                {['Oral', 'Sublingual', 'Tópica', 'Subcutânea', 'Inalatória', 'Sonda (SNE/GTT)', 'Ocular', 'Outra'].map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
            <label className="input-field">
              <span>Horários</span>
              <input value={horarios} onChange={e => setHorarios(e.target.value)} maxLength={160} placeholder="Ex.: 08h e 20h" />
            </label>
          </div>
          <div className="attachment-form-grid">
            <label className="input-field">
              <span>Indicação / motivo</span>
              <input value={motivo} onChange={e => setMotivo(e.target.value)} maxLength={240} placeholder="Ex.: Hipertensão arterial" />
            </label>
            <label className="input-field">
              <span>Observação / prescrição</span>
              <input value={observacao} onChange={e => setObservacao(e.target.value)} maxLength={400} placeholder="Ex.: Prescrito pelo Dr. Silva em 02/12" />
            </label>
          </div>
          <div className="modal-footer">
            <button type="button" className="secondary small" onClick={() => setShowForm(false)}>Cancelar</button>
            <button type="submit" className="primary small" disabled={saving || !nome.trim()}>
              <Check size={15} />{saving ? 'Salvando…' : 'Salvar medicamento'}
            </button>
          </div>
        </form>
      )}

      {clinicalMeds.length > 0 && (
        <div className="meds-block">
          <h4>Acompanhamento de enfermagem ({clinicalMeds.length})</h4>
          <div className="meds-list">
            {clinicalMeds.map(med => (
              <article key={med.MedicamentoClinicoId} className={`med-row status-${med.Status.toLowerCase()}`}>
                <div>
                  <div className="med-row-top">
                    <strong>{med.Nome}</strong>
                    <span className={`med-status-badge status-${med.Status.toLowerCase()}`}>{med.Status}</span>
                  </div>
                  <small>
                    {[med.Dose, med.Via, med.Horarios && `Horários: ${med.Horarios}`, med.Motivo].filter(Boolean).join(' · ') || 'Sem posologia detalhada'}
                  </small>
                  {med.Observacao && <p>{med.Observacao}</p>}
                  <small className="med-updated">Atualizado em {new Date(med.AtualizadoEm).toLocaleDateString('pt-BR')} · {med.Enfermeira || 'Equipe clínica'}</small>
                </div>
                <div className="med-row-actions">
                  {med.Status !== 'SUSPENSO' ? (
                    <button type="button" className="secondary small" onClick={() => void toggleStatus(med, 'SUSPENSO')}>
                      <PauseCircle size={13} />Suspender
                    </button>
                  ) : (
                    <button type="button" className="secondary small" onClick={() => void toggleStatus(med, 'ATIVO')}>
                      <RotateCcw size={13} />Reativar
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {legacyMeds.length > 0 && (
        <div className="meds-block">
          <h4>Registrados na Ficha de Anamnese ({legacyMeds.length})</h4>
          <div className="meds-list">
            {legacyMeds.map(med => (
              <article key={med.MedicamentoId} className="med-row status-legacy">
                <div>
                  <strong>{med.Nome || 'Medicamento'}</strong>
                  <small>{[med.Dose, med.Horarios && `Horários: ${med.Horarios}`, med.Motivo].filter(Boolean).join(' · ') || 'Cadastro legado'}</small>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {!clinicalMeds.length && !legacyMeds.length && (
        <div className="history-empty">
          <div className="empty-icon"><Pill size={20} /></div>
          <span>Nenhum medicamento registrado para este paciente.</span>
        </div>
      )}
    </section>
  )
}
