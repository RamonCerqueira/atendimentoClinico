'use client'

import { useMemo, useState } from 'react'
import { Activity, CheckCircle2, ClipboardCheck, Plus, ShieldAlert, X } from 'lucide-react'
import { evaluateGeriatricScale, GERIATRIC_SCALES, type GeriatricScaleType } from '@/lib/geriatricScales'

export type GeriatricScaleRow = {
  AvaliacaoId: number
  CodCli: number
  Tipo: GeriatricScaleType
  Pontuacao: number
  Classificacao: string
  NivelRisco: 'baixo' | 'moderado' | 'alto' | 'critico'
  Observacao?: string | null
  DataHora: string
  Enfermeira?: string | null
  EnfermeiraCoren?: string | null
}

const SCALE_ORDER: GeriatricScaleType[] = ['BRADEN', 'MORSE', 'KATZ', 'DOR_EVA']

export default function GeriatricScalesPanel({
  patientId,
  evaluations,
  onChanged,
}: {
  patientId: number
  evaluations: GeriatricScaleRow[]
  onChanged: () => void | Promise<void>
}) {
  const [activeType, setActiveType] = useState<GeriatricScaleType | null>(null)
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [observacao, setObservacao] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const latestByType = useMemo(() => {
    const map = new Map<GeriatricScaleType, GeriatricScaleRow>()
    for (const row of evaluations) {
      if (!map.has(row.Tipo)) map.set(row.Tipo, row)
    }
    return map
  }, [evaluations])

  const activeDef = activeType ? GERIATRIC_SCALES[activeType] : null
  const previewResult = activeType ? evaluateGeriatricScale(activeType, answers) : null

  function openScale(type: GeriatricScaleType) {
    setActiveType(type)
    setAnswers({})
    setObservacao('')
    setError('')
    setNotice('')
  }

  async function saveEvaluation(event: React.FormEvent) {
    event.preventDefault()
    if (!activeType || !previewResult) {
      setError('Responda todos os itens da escala para calcular e salvar.')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const res = await fetch(`/api/atendimento-clinico/pacientes/${patientId}/escalas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo: activeType, respostas: answers, observacao: observacao.trim() || undefined }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.mensagem || 'Não foi possível salvar a avaliação.')
      setNotice(`${GERIATRIC_SCALES[activeType].title} salva: ${previewResult.pontuacao} pts (${previewResult.classificacao}).`)
      setActiveType(null)
      setAnswers({})
      setObservacao('')
      await onChanged()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível salvar a avaliação.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="panel geriatric-scales-panel">
      <div className="panel-heading">
        <div>
          <h2><ClipboardCheck size={18} /> Escalas clínicas geriátricas</h2>
          <p>Avaliações padronizadas com cálculo automático de risco e histórico longitudinal.</p>
        </div>
      </div>

      {error && <div className="alert error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      {notice && <div className="alert success" role="status" style={{ marginBottom: 12 }}>{notice}</div>}

      <div className="geriatric-scale-cards">
        {SCALE_ORDER.map(type => {
          const def = GERIATRIC_SCALES[type]
          const latest = latestByType.get(type)
          return (
            <article key={type} className={`geriatric-scale-card ${latest ? `risk-${latest.NivelRisco}` : ''}`}>
              <div className="geriatric-scale-head">
                <div>
                  <strong>{def.title}</strong>
                  <small>{def.subtitle}</small>
                </div>
                {latest && <span className={`risk-pill risk-${latest.NivelRisco}`}>{latest.Pontuacao} pts</span>}
              </div>
              {latest ? (
                <div className="geriatric-scale-latest">
                  <strong>{latest.Classificacao}</strong>
                  <small>{new Date(latest.DataHora).toLocaleDateString('pt-BR')} · {latest.Enfermeira || 'Equipe clínica'}</small>
                </div>
              ) : (
                <p className="geriatric-scale-empty">Nenhuma aplicação registrada ainda.</p>
              )}
              <button type="button" className="secondary small" onClick={() => openScale(type)}>
                <Plus size={14} />{latest ? 'Nova aplicação' : 'Aplicar escala'}
              </button>
            </article>
          )
        })}
      </div>

      {activeDef && activeType && (
        <form onSubmit={saveEvaluation} className="geriatric-scale-form">
          <div className="geriatric-scale-form-head">
            <div>
              <span className="eyebrow">APLICAÇÃO PADRONIZADA</span>
              <h3>{activeDef.title} — {activeDef.subtitle}</h3>
            </div>
            <button type="button" className="icon-button" onClick={() => setActiveType(null)} aria-label="Fechar"><X size={17} /></button>
          </div>

          <div className="geriatric-questions-grid">
            {activeDef.questions.map(q => (
              <fieldset key={q.id} className="geriatric-question">
                <legend>{q.label}</legend>
                <div className="geriatric-options">
                  {q.options.map(opt => {
                    const selected = answers[q.id] === opt.score
                    return (
                      <button
                        key={`${q.id}-${opt.score}`}
                        type="button"
                        className={selected ? 'active' : ''}
                        onClick={() => setAnswers(prev => ({ ...prev, [q.id]: opt.score }))}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </fieldset>
            ))}
          </div>

          {previewResult && (
            <div className={`geriatric-preview-box risk-${previewResult.nivelRisco}`} role="status">
              {previewResult.nivelRisco === 'critico' || previewResult.nivelRisco === 'alto' ? <ShieldAlert size={18} /> : <CheckCircle2 size={18} />}
              <div>
                <strong>Resultado: {previewResult.pontuacao} pontos · {previewResult.classificacao}</strong>
                <span>{previewResult.orientacao}</span>
              </div>
            </div>
          )}

          <label className="input-field">
            <span>Observação clínica (opcional)</span>
            <input value={observacao} onChange={e => setObservacao(e.target.value)} maxLength={500} placeholder="Conduta adotada ou contexto da avaliação…" />
          </label>

          <div className="modal-footer">
            <button type="button" className="secondary small" onClick={() => setActiveType(null)}>Cancelar</button>
            <button type="submit" className="primary small" disabled={saving || !previewResult}>
              {saving ? 'Salvando…' : 'Salvar avaliação no prontuário'}
            </button>
          </div>
        </form>
      )}

      {evaluations.length > 0 && (
        <div className="geriatric-history">
          <h4><Activity size={15} /> Histórico de escalas aplicadas ({evaluations.length})</h4>
          <div className="geriatric-history-list">
            {evaluations.map(row => (
              <article key={row.AvaliacaoId} className="geriatric-history-item">
                <div>
                  <strong>{GERIATRIC_SCALES[row.Tipo]?.title || row.Tipo}</strong>
                  <small>{new Date(row.DataHora).toLocaleString('pt-BR')} · {row.Enfermeira || 'Equipe clínica'}{row.EnfermeiraCoren ? ` (${row.EnfermeiraCoren})` : ''}</small>
                  {row.Observacao && <p>{row.Observacao}</p>}
                </div>
                <span className={`risk-pill risk-${row.NivelRisco}`}>{row.Pontuacao} pts · {row.Classificacao}</span>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
