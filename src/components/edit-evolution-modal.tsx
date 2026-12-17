'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Check, ShieldCheck, Star, X } from 'lucide-react'
import { parseStoredStringList } from '@/lib/clinicalVitals'

export type EditableEvolution = {
  EvolucaoId: number
  DataHora: string
  Enfermeira?: string | null
  EnfermeiraCodUsu?: number
  PressaoArterial?: string | null
  Spo2?: string | null
  FrequenciaCardiaca?: string | null
  Temperatura?: string | null
  FrequenciaRespiratoria?: string | null
  Hgt?: string | null
  Consciencia?: string | null
  CondicaoGeral?: string | null
  Pele?: string | null
  Observacoes?: string | null
  PossuiLpp?: string | null
  LocalizacaoLpp?: string | null
  GrauLpp?: string | null
  Curativos?: string | null
  Lesoes?: string | null
  Satisfacao?: string | null
  SatisfacaoMonitoramentoComunicacao?: number | null
  SatisfacaoSuporteEnfermagem?: number | null
  SatisfacaoCuidadoresDia?: number | null
  SatisfacaoCuidadoresNoite?: number | null
}

const CONSCIENCE_OPTIONS = ['Lúcido', 'Sonolento', 'Desorientado', 'Inconsciente']
const GENERAL_OPTIONS = ['Ótima', 'Boa', 'Regular', 'Crítica']
const SKIN_OPTIONS = ['Íntegra', 'Hidratada', 'Ressecada', 'Edema', 'Hematoma', 'Lesão']
const DRESSING_OPTIONS = ['Curativo', 'Troca de curativo', 'Higiene de lesão', 'Avaliação de pele', 'Orientação de prevenção']
const LPP_GRADES = ['Estágio 1', 'Estágio 2', 'Estágio 3', 'Estágio 4', 'Não classificável', 'Tissular profunda']

const RATING_FIELDS = [
  { key: 'satisfacaoMonitoramentoComunicacao', label: 'Monitoramento e comunicação' },
  { key: 'satisfacaoSuporteEnfermagem', label: 'Suporte da enfermagem' },
  { key: 'satisfacaoCuidadoresDia', label: 'Cuidadores (diurno)' },
  { key: 'satisfacaoCuidadoresNoite', label: 'Cuidadores (noturno)' },
] as const

export default function EditEvolutionModal({
  patientId,
  patientName,
  evolution,
  onClose,
  onSaved,
}: {
  patientId: number
  patientName: string
  evolution: EditableEvolution
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [pa, setPa] = useState(evolution.PressaoArterial || '')
  const [spo2, setSpo2] = useState(evolution.Spo2 || '')
  const [fc, setFc] = useState(evolution.FrequenciaCardiaca || '')
  const [temperatura, setTemperatura] = useState(evolution.Temperatura || '')
  const [fr, setFr] = useState(evolution.FrequenciaRespiratoria || '')
  const [hgt, setHgt] = useState(evolution.Hgt || '')
  const [consciencia, setConsciencia] = useState(evolution.Consciencia || '')
  const [condicaoGeral, setCondicaoGeral] = useState(evolution.CondicaoGeral || '')
  const [pele, setPele] = useState<string[]>(() => parseStoredStringList(evolution.Pele))
  const [lpp, setLpp] = useState(evolution.PossuiLpp || 'Não')
  const [localizacaoLpp, setLocalizacaoLpp] = useState(evolution.LocalizacaoLpp || '')
  const [grauLpp, setGrauLpp] = useState(evolution.GrauLpp || '')
  const [curativos, setCurativos] = useState<string[]>(() => parseStoredStringList(evolution.Curativos))
  const [lesoes, setLesoes] = useState(evolution.Lesoes || '')
  const [observacoes, setObservacoes] = useState(evolution.Observacoes || '')
  const [satisfacao, setSatisfacao] = useState(evolution.Satisfacao || '')
  const [ratings, setRatings] = useState({
    satisfacaoMonitoramentoComunicacao: Number(evolution.SatisfacaoMonitoramentoComunicacao || 0),
    satisfacaoSuporteEnfermagem: Number(evolution.SatisfacaoSuporteEnfermagem || 0),
    satisfacaoCuidadoresDia: Number(evolution.SatisfacaoCuidadoresDia || 0),
    satisfacaoCuidadoresNoite: Number(evolution.SatisfacaoCuidadoresNoite || 0),
  })
  const [motivoEdicao, setMotivoEdicao] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, saving])

  function toggleItem(list: string[], setList: (next: string[]) => void, value: string) {
    setList(list.includes(value) ? list.filter(item => item !== value) : [...list, value])
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      const response = await fetch(`/api/atendimento-clinico/pacientes/${patientId}/evolucoes/${evolution.EvolucaoId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pa,
          spo2,
          fc,
          temperatura,
          fr,
          hgt,
          consciencia,
          condicaoGeral,
          pele,
          lpp,
          localizacaoLpp: lpp === 'Sim' ? localizacaoLpp : '',
          grauLpp: lpp === 'Sim' ? grauLpp : '',
          curativos,
          lesoes,
          observacoes,
          satisfacao,
          ...ratings,
          motivoEdicao: motivoEdicao.trim() || undefined,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.mensagem || 'Não foi possível salvar a edição da evolução.')
      onSaved(data.mensagem || 'Evolução atualizada e registrada na auditoria.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível salvar a edição da evolução.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <section
        className="booking-modal booking-modal-grouped"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-evolution-title"
        style={{ maxWidth: 760, maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">EDITAR EVOLUÇÃO CONCLUÍDA · #{evolution.EvolucaoId}</span>
            <h2 id="edit-evolution-title">{patientName}</h2>
            <p>
              Registro original em {new Date(evolution.DataHora).toLocaleString('pt-BR')} · {evolution.Enfermeira || 'Equipe clínica'}
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} disabled={saving} aria-label="Fechar">
            <X size={19} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16, padding: '4px 2px' }}>
          <div
            role="note"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'rgba(13, 148, 136, 0.08)',
              color: 'var(--text)',
              fontSize: 13,
            }}
          >
            <ShieldCheck size={16} style={{ flexShrink: 0, color: 'var(--brand)' }} />
            <span>A edição será gravada na trilha de auditoria com seu usuário, data/hora e o detalhamento dos campos alterados.</span>
          </div>

          {error && (
            <div role="alert" className="toast toast-error" style={{ position: 'static', width: '100%' }}>
              <AlertTriangle size={16} />
              <span className="flex-1">{error}</span>
            </div>
          )}

          <div>
            <strong style={{ display: 'block', marginBottom: 8, fontSize: 13 }}>Sinais vitais</strong>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
              <label className="input-field"><span>PA (mmHg)</span><input value={pa} onChange={e => setPa(e.target.value)} placeholder="120/80" maxLength={30} /></label>
              <label className="input-field"><span>SpO₂ (%)</span><input value={spo2} onChange={e => setSpo2(e.target.value)} placeholder="97" maxLength={20} /></label>
              <label className="input-field"><span>FC (bpm)</span><input value={fc} onChange={e => setFc(e.target.value)} placeholder="72" maxLength={20} /></label>
              <label className="input-field"><span>Temp. (°C)</span><input value={temperatura} onChange={e => setTemperatura(e.target.value)} placeholder="36.5" maxLength={20} /></label>
              <label className="input-field"><span>FR (irpm)</span><input value={fr} onChange={e => setFr(e.target.value)} placeholder="18" maxLength={20} /></label>
              <label className="input-field"><span>HGT (mg/dL)</span><input value={hgt} onChange={e => setHgt(e.target.value)} placeholder="105" maxLength={20} /></label>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <label className="input-field">
              <span>Nível de consciência</span>
              <select value={consciencia} onChange={e => setConsciencia(e.target.value)}>
                <option value="">Não informado</option>
                {CONSCIENCE_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
              </select>
            </label>
            <label className="input-field">
              <span>Condição geral</span>
              <select value={condicaoGeral} onChange={e => setCondicaoGeral(e.target.value)}>
                <option value="">Não informado</option>
                {GENERAL_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
              </select>
            </label>
          </div>

          <div>
            <strong style={{ display: 'block', marginBottom: 6, fontSize: 13 }}>Aspecto da pele</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {SKIN_OPTIONS.map(opt => {
                const active = pele.includes(opt)
                return (
                  <button
                    key={opt}
                    type="button"
                    className={active ? 'primary small' : 'secondary small'}
                    onClick={() => toggleItem(pele, setPele, opt)}
                  >
                    {active && <Check size={13} />}
                    {opt}
                  </button>
                )
              })}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <label className="input-field">
              <span>Lesão por pressão (LPP)</span>
              <select value={lpp} onChange={e => setLpp(e.target.value)}>
                <option value="Não">Não</option>
                <option value="Sim">Sim</option>
              </select>
            </label>
            {lpp === 'Sim' && (
              <>
                <label className="input-field"><span>Localização LPP</span><input value={localizacaoLpp} onChange={e => setLocalizacaoLpp(e.target.value)} maxLength={300} /></label>
                <label className="input-field">
                  <span>Grau / Estágio LPP</span>
                  <select value={grauLpp} onChange={e => setGrauLpp(e.target.value)}>
                    <option value="">Selecione</option>
                    {LPP_GRADES.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                </label>
              </>
            )}
          </div>

          <div>
            <strong style={{ display: 'block', marginBottom: 6, fontSize: 13 }}>Cuidados realizados</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {DRESSING_OPTIONS.map(opt => {
                const active = curativos.includes(opt)
                return (
                  <button
                    key={opt}
                    type="button"
                    className={active ? 'primary small' : 'secondary small'}
                    onClick={() => toggleItem(curativos, setCurativos, opt)}
                  >
                    {active && <Check size={13} />}
                    {opt}
                  </button>
                )
              })}
            </div>
          </div>

          <label className="input-field">
            <span>Lesões / detalhes de pele</span>
            <textarea rows={2} value={lesoes} onChange={e => setLesoes(e.target.value)} maxLength={2000} />
          </label>

          <label className="input-field">
            <span>Observações clínicas</span>
            <textarea rows={3} value={observacoes} onChange={e => setObservacoes(e.target.value)} maxLength={4000} />
          </label>

          <div>
            <strong style={{ display: 'block', marginBottom: 8, fontSize: 13 }}>Satisfação</strong>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginBottom: 10 }}>
              {RATING_FIELDS.map(field => (
                <div key={field.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 10px', borderRadius: 10, border: '1px solid var(--line)' }}>
                  <span style={{ fontSize: 12.5 }}>{field.label}</span>
                  <div style={{ display: 'flex', gap: 2 }}>
                    {[1, 2, 3, 4, 5].map(score => (
                      <button
                        key={score}
                        type="button"
                        aria-label={`${field.label}: ${score} de 5`}
                        onClick={() => setRatings(prev => ({ ...prev, [field.key]: prev[field.key] === score ? 0 : score }))}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                          padding: 2,
                          color: ratings[field.key] >= score ? '#d97706' : '#cbd5e1',
                        }}
                      >
                        <Star size={16} fill={ratings[field.key] >= score ? 'currentColor' : 'none'} />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <label className="input-field">
              <span>Comentário do contratante / satisfação</span>
              <textarea rows={2} value={satisfacao} onChange={e => setSatisfacao(e.target.value)} maxLength={2000} />
            </label>
          </div>

          <label className="input-field">
            <span>Motivo da edição (opcional — registrado na auditoria)</span>
            <input
              value={motivoEdicao}
              onChange={e => setMotivoEdicao(e.target.value)}
              placeholder="Ex.: Correção de aferição ou complemento de observação clínica"
              maxLength={200}
            />
          </label>

          <div className="modal-footer" style={{ paddingTop: 8 }}>
            <button type="button" className="secondary" onClick={onClose} disabled={saving}>Cancelar</button>
            <button type="submit" className="primary" disabled={saving}>
              {saving ? 'Salvando edição…' : 'Salvar alterações'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
