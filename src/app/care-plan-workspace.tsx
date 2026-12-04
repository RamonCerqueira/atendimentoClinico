'use client'

import { useState } from 'react'
import { Check, ClipboardCheck, Copy, Save } from 'lucide-react'
import WhatsAppIcon from './whatsapp-icon'

export type CareRoutineChecklist = {
  decubito?: string
  hidratacao?: string
  dietaVia?: string
  dispositivos?: string[]
  curativoFreq?: string
  higiene?: string
}

export type CarePlan = {
  PlanoId?: number
  Objetivos?: string | null
  Cuidados?: string | null
  Riscos?: string | null
  Contatos?: string | null
  RotinaChecklist?: string | null
  RevisarEm?: string | null
  CriadoEm?: string | null
  Enfermeira?: string | null
  EnfermeiraCoren?: string | null
}
export type CarePlanDraft = {
  Objetivos: string
  Cuidados: string
  Riscos: string
  Contatos: string
  RevisarEm: string
  RotinaChecklist?: CareRoutineChecklist
}

const DEVICES = ['SNE / SNG', 'Gastrostomia (GTT)', 'Sonda vesical (SVD)', 'Oxigenoterapia (O₂)', 'Traqueostomia', 'Colchão pneumático']

export function parseCareRoutine(raw?: string | null): CareRoutineChecklist {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as CareRoutineChecklist) : {}
  } catch {
    return {}
  }
}

export default function CarePlanWorkspace({ plan, versions, draft, setDraft, saving, onSave, patientName }: {
  plan: CarePlan | null
  versions: CarePlan[]
  draft: CarePlanDraft
  setDraft: (draft: CarePlanDraft) => void
  saving: boolean
  onSave: (event: React.FormEvent) => void
  patientName?: string
}) {
  const [copied, setCopied] = useState(false)
  const routine = draft.RotinaChecklist || {}

  function updateRoutine<K extends keyof CareRoutineChecklist>(key: K, value: CareRoutineChecklist[K]) {
    setDraft({ ...draft, RotinaChecklist: { ...routine, [key]: value } })
  }

  function toggleDevice(device: string) {
    const current = routine.dispositivos || []
    const next = current.includes(device) ? current.filter(d => d !== device) : [...current, device]
    updateRoutine('dispositivos', next)
  }

  function buildCaregiverGuide() {
    const lines = [
      `📋 *GUIA DE CUIDADOS — CUIDA E AMOR*${patientName ? `\nPaciente: *${patientName}*` : ''}`,
      draft.Objetivos.trim() ? `🎯 *Objetivos:* ${draft.Objetivos.trim()}` : '',
      routine.decubito ? `🔄 *Mudança de decúbito:* ${routine.decubito}` : '',
      routine.hidratacao ? `💧 *Oferta hídrica:* ${routine.hidratacao}` : '',
      routine.dietaVia ? `🍽️ *Dieta / via alimentar:* ${routine.dietaVia}` : '',
      routine.dispositivos?.length ? `🩺 *Dispositivos em uso:* ${routine.dispositivos.join(', ')}` : '',
      routine.curativoFreq ? `🩹 *Curativos:* ${routine.curativoFreq}` : '',
      draft.Cuidados.trim() ? `✅ *Cuidados e orientações:* ${draft.Cuidados.trim()}` : '',
      draft.Riscos.trim() ? `⚠️ *Riscos e sinais de alerta:* ${draft.Riscos.trim()}` : '',
      draft.Contatos.trim() ? `📞 *Contatos:* ${draft.Contatos.trim()}` : '',
    ].filter(Boolean)
    return lines.join('\n\n')
  }

  async function copyGuide() {
    try {
      await navigator.clipboard.writeText(buildCaregiverGuide())
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      // Ignore clipboard failure
    }
  }

  const guideText = buildCaregiverGuide()

  return <section className="panel care-plan-panel">
    <div className="panel-heading">
      <div><h2><ClipboardCheck size={18} /> Plano de cuidado</h2><p>Orientações estruturadas para manter o cuidado consistente entre enfermagem e cuidadores.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        {plan?.CriadoEm && <span className="history-count">Atualizado {new Date(plan.CriadoEm).toLocaleDateString('pt-BR')}</span>}
        <button type="button" className="secondary small" onClick={() => void copyGuide()}>
          {copied ? <Check size={14} /> : <Copy size={14} />}{copied ? 'Guia copiado' : 'Copiar guia'}
        </button>
        <a className="btn-pastel-confirm small" href={`https://wa.me/?text=${encodeURIComponent(guideText)}`} target="_blank" rel="noreferrer">
          <WhatsAppIcon size={14} />Enviar guia
        </a>
      </div>
    </div>
    <form className="care-plan-form" onSubmit={onSave}>
      <div className="care-routine-box">
        <span className="eyebrow">CHECKLIST DE ROTINA PARA CUIDADORES</span>
        <div className="care-routine-grid">
          <label className="input-field">
            <span>Mudança de decúbito</span>
            <select value={routine.decubito || ''} onChange={e => updateRoutine('decubito', e.target.value)}>
              <option value="">Não aplicável / livre</option>
              <option value="A cada 2 horas">A cada 2 horas</option>
              <option value="A cada 3 horas">A cada 3 horas</option>
              <option value="A cada 4 horas">A cada 4 horas</option>
              <option value="Estímulo de deambulação assistida">Estímulo de deambulação assistida</option>
            </select>
          </label>
          <label className="input-field">
            <span>Oferta hídrica</span>
            <input value={routine.hidratacao || ''} onChange={e => updateRoutine('hidratacao', e.target.value)} maxLength={120} placeholder="Ex.: 150 ml a cada 2h / espessante" />
          </label>
          <label className="input-field">
            <span>Dieta / via alimentar</span>
            <input value={routine.dietaVia || ''} onChange={e => updateRoutine('dietaVia', e.target.value)} maxLength={120} placeholder="Ex.: Pastosa oral · Cabeceira 45°" />
          </label>
          <label className="input-field">
            <span>Frequência de curativos</span>
            <input value={routine.curativoFreq || ''} onChange={e => updateRoutine('curativoFreq', e.target.value)} maxLength={120} placeholder="Ex.: 1x ao dia após banho" />
          </label>
        </div>
        <div className="care-devices-row">
          <small>Dispositivos / suportes ativos:</small>
          <div className="care-devices-chips">
            {DEVICES.map(device => {
              const active = (routine.dispositivos || []).includes(device)
              return (
                <button key={device} type="button" className={active ? 'active' : ''} onClick={() => toggleDevice(device)}>
                  {active && <Check size={12} />}{device}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="care-plan-grid">
        <label className="input-field"><span>Objetivos do cuidado</span><textarea rows={3} maxLength={8000} value={draft.Objetivos} onChange={event => setDraft({ ...draft, Objetivos: event.target.value })} placeholder="Ex.: manter conforto, mobilidade e hidratação…" /></label>
        <label className="input-field"><span>Cuidados e orientações</span><textarea rows={3} maxLength={12000} value={draft.Cuidados} onChange={event => setDraft({ ...draft, Cuidados: event.target.value })} placeholder="Rotina, precauções e instruções para a equipe…" /></label>
        <label className="input-field"><span>Riscos e sinais de alerta</span><textarea rows={3} maxLength={8000} value={draft.Riscos} onChange={event => setDraft({ ...draft, Riscos: event.target.value })} placeholder="O que observar e quando comunicar a equipe…" /></label>
        <label className="input-field"><span>Contatos e plano de comunicação</span><textarea rows={3} maxLength={4000} value={draft.Contatos} onChange={event => setDraft({ ...draft, Contatos: event.target.value })} placeholder="Responsável, equipe e fluxo de comunicação…" /></label>
      </div>
      <div className="care-plan-footer"><label className="input-field"><span>Revisar plano em</span><input type="date" value={draft.RevisarEm} onChange={event => setDraft({ ...draft, RevisarEm: event.target.value })} /></label><div>{plan?.Enfermeira && <span>Última versão registrada por {plan.Enfermeira}{plan.EnfermeiraCoren ? ` (${plan.EnfermeiraCoren})` : ''}</span>}<button className="secondary" disabled={saving}><Save size={16} />{saving ? 'Salvando…' : 'Salvar nova versão'}</button></div></div>
    </form>
      {versions.length > 1 && <details className="care-plan-history"><summary>{versions.length - 1} versão{versions.length === 2 ? '' : 'ões'} anterior{versions.length === 2 ? '' : 'es'} do plano</summary><div>{versions.slice(1).map(version => <article key={version.PlanoId}><strong>{version.CriadoEm ? new Date(version.CriadoEm).toLocaleString('pt-BR') : 'Versão anterior'} · {version.Enfermeira || 'Equipe clínica'}</strong><p>{version.Objetivos || version.Cuidados || 'Plano sem descrição registrada.'}</p></article>)}</div></details>}
  </section>
}
