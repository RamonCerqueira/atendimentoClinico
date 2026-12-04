'use client'

import { useEffect, useRef, useState } from 'react'
import { Activity, AlertTriangle, Brain, Check, ChevronDown, ChevronLeft, ChevronRight, ClipboardCheck, Clock3, Droplet, HeartPulse, History, Info, ShieldAlert, ShieldCheck, Star, Stethoscope, Thermometer, UserRound, Wind, X } from 'lucide-react'
import CarePlanWorkspace, { type CarePlan, type CarePlanDraft } from './care-plan-workspace'
import {
  assessBloodPressure,
  assessHeartRate,
  assessHgt,
  assessRespiratoryRate,
  assessSpo2,
  assessTemperature,
  parseStoredStringList,
} from '@/lib/clinicalVitals'

type ClinicalForm = {
  pa: string; spo2: string; fc: string; temperatura: string; fr: string; hgt: string
  consciencia: string; condicaoGeral: string; pele: string[]; observacoes: string
  lpp: string; localizacaoLpp: string; grauLpp: string; curativos: string[]; lesoes: string
  satisfacao: string; satisfacaoMonitoramentoComunicacao: number; satisfacaoSuporteEnfermagem: number
  satisfacaoCuidadoresDia: number; satisfacaoCuidadoresNoite: number
}

type LatestEvolution = { EvolucaoId: number; DataHora: string; Enfermeira?: string; PressaoArterial?: string; Spo2?: string; FrequenciaCardiaca?: string; Temperatura?: string; FrequenciaRespiratoria?: string; Hgt?: string; Consciencia?: string; CondicaoGeral?: string; Pele?: string; Observacoes?: string; PossuiLpp?: string; LocalizacaoLpp?: string; GrauLpp?: string; Curativos?: string; Lesoes?: string }

const steps = [
  { title: 'Sinais vitais', mobileTitle: 'Sinais', description: 'Registre as medidas aferidas.' },
  { title: 'Avaliação geral', mobileTitle: 'Geral', description: 'Descreva como o paciente está.' },
  { title: 'Pele e curativos', mobileTitle: 'Pele', description: 'Registre lesões e cuidados realizados.' },
  { title: 'Plano de cuidado', mobileTitle: 'Plano', description: 'Revise as orientações contínuas do paciente.' },
  { title: 'Satisfação', mobileTitle: 'Satisf.', description: 'Avalie o cuidado e registre comentários.' },
]

function ChoiceFieldset({ legend, options, value, onChange, multiple = false }: {
  legend: string
  options: string[]
  value: string | string[]
  onChange: (value: string) => void
  multiple?: boolean
}) {
  const legendIcons = {
    'Nível de consciência': Brain,
    'Condição geral': HeartPulse,
    'Aspecto da pele': ShieldCheck,
    'Lesão por pressão (LPP)': ShieldAlert,
    'Cuidados realizados': ClipboardCheck,
  }
  const LegendIcon = legendIcons[legend as keyof typeof legendIcons]
  return <fieldset className={`choice-field ${multiple ? 'multiple-choice' : ''}`}>
    <legend>{LegendIcon && <LegendIcon size={16} aria-hidden="true" />}<span>{legend}</span></legend>
    {!multiple && <span className="choice-hint">Clique novamente na opção marcada para limpar a seleção.</span>}
    <div className="choice-grid">{options.map(option => {
      const checked = Array.isArray(value) ? value.includes(option) : value === option
      const nextValue = !multiple && !Array.isArray(value) && value === option ? '' : option
      return <label className={`choice-card ${checked ? 'selected' : ''}`} key={option}>
        <input type={multiple ? 'checkbox' : 'radio'} name={legend} checked={checked} onClick={event => { if (!multiple && checked) { event.preventDefault(); onChange('') } }} onChange={() => onChange(nextValue)} />
        <span className="choice-indicator" aria-hidden="true">{checked && <Check size={14} strokeWidth={2.5} />}</span>
        <span className="choice-card-label">{option}</span>
      </label>
    })}</div>
  </fieldset>
}

const VITAL_GUIDANCE: Record<'pa' | 'spo2' | 'fc' | 'temperatura' | 'fr' | 'hgt', { critical: string; attention: string }> = {
  pa: {
    critical: 'Pressão arterial em faixa crítica (sistólica ≥ 160 / < 90 ou diastólica ≥ 100 / < 55). Reavalie e siga o protocolo clínico.',
    attention: 'Pressão arterial em faixa de atenção (140–159 / 90–99 ou limítrofe). Considere a linha de base do paciente.',
  },
  spo2: {
    critical: 'SpO₂ abaixo de 92% (dessaturação). Confirme a aferição e acione o protocolo clínico.',
    attention: 'SpO₂ entre 92% e 94% (limítrofe). Monitore padrão respiratório e histórico do paciente.',
  },
  fc: {
    critical: 'Frequência cardíaca crítica (< 50 ou > 110 bpm). Reavalie pulso e sinais de instabilidade.',
    attention: 'Frequência cardíaca em atenção (50–59 ou 101–110 bpm). Avalie medicações e repouso.',
  },
  temperatura: {
    critical: 'Temperatura crítica (≥ 37,8°C febre ou < 35,5°C hipotermia). Avalie foco e siga o protocolo.',
    attention: 'Temperatura em atenção (subfebril 37,3–37,7°C ou baixa 35,5–35,9°C). Reavalie durante a visita.',
  },
  fr: {
    critical: 'Frequência respiratória crítica (< 10 ou > 24 irpm). Observe esforço respiratório e SpO₂.',
    attention: 'Frequência respiratória fora da faixa habitual (10–11 ou 21–24 irpm). Monitore o paciente.',
  },
  hgt: {
    critical: 'Glicemia crítica (< 70 mg/dL hipoglicemia ou > 250 mg/dL hiperglicemia). Aja conforme protocolo.',
    attention: 'Glicemia elevada (181–250 mg/dL). Verifique alimentação, hidratação e plano terapêutico.',
  },
}

function vitalAlert(key: 'pa' | 'spo2' | 'fc' | 'temperatura' | 'fr' | 'hgt', raw: string) {
  if (!raw.trim()) return null
  const assessment =
    key === 'pa' ? assessBloodPressure(raw)
    : key === 'spo2' ? assessSpo2(raw)
    : key === 'fc' ? assessHeartRate(raw)
    : key === 'temperatura' ? assessTemperature(raw)
    : key === 'fr' ? assessRespiratoryRate(raw)
    : assessHgt(raw)
  if (assessment.tone !== 'critical' && assessment.tone !== 'attention') return null
  return {
    level: assessment.tone,
    badge: assessment.badge,
    message: `${assessment.badge}: ${VITAL_GUIDANCE[key][assessment.tone]}`,
  }
}

export default function ClinicalEvolutionForm({ form, setForm, saving, draftState, draftOwnerName, onSave, onToggle, patientName, patientId, plan, planVersions, planDraft, setPlanDraft, savingPlan, onSavePlan, latestEvolution }: {
  form: ClinicalForm
  setForm: (form: ClinicalForm) => void
  saving: boolean
  draftState: 'clean' | 'loading' | 'saving' | 'saved' | 'offline' | 'error'
  draftOwnerName?: string | null
  onSave: (event: React.FormEvent) => void
  onToggle: (field: 'pele' | 'curativos', value: string) => void
  patientName: string
  patientId: number
  plan: CarePlan | null
  planVersions: CarePlan[]
  planDraft: CarePlanDraft
  setPlanDraft: (draft: CarePlanDraft) => void
  savingPlan: boolean
  onSavePlan: (event: React.FormEvent) => void
  latestEvolution?: LatestEvolution
}) {
  const [step, setStep] = useState(0)
  const [latestOpen, setLatestOpen] = useState(false)
  const [planLeaveWarning, setPlanLeaveWarning] = useState(false)
  const wasSaving = useRef(false)

  useEffect(() => {
    setStep(0)
    setPlanLeaveWarning(false)
  }, [patientId])

  useEffect(() => {
    if (saving) {
      wasSaving.current = true
      return
    }
    if (!wasSaving.current) return
    wasSaving.current = false
    const isBlank = Object.values(form).every(value => Array.isArray(value) ? value.length === 0 : value === '' || value === 0)
    if (isBlank) setStep(0)
  }, [saving, form])

  const planHasUnsavedChanges = (() => {
    const baseObj = String(plan?.Objetivos || '').trim()
    const baseCui = String(plan?.Cuidados || '').trim()
    const baseRis = String(plan?.Riscos || '').trim()
    const baseCon = String(plan?.Contatos || '').trim()
    const baseRev = plan?.RevisarEm ? new Date(plan.RevisarEm).toISOString().slice(0, 10) : ''
    return (
      planDraft.Objetivos.trim() !== baseObj
      || planDraft.Cuidados.trim() !== baseCui
      || planDraft.Riscos.trim() !== baseRis
      || planDraft.Contatos.trim() !== baseCon
      || planDraft.RevisarEm.trim() !== baseRev
    )
  })()

  useEffect(() => {
    if (!planHasUnsavedChanges) setPlanLeaveWarning(false)
  }, [planHasUnsavedChanges])

  function changeStep(next: number) {
    if (step === 3 && next !== 3 && planHasUnsavedChanges && !planLeaveWarning) {
      setPlanLeaveWarning(true)
      return
    }
    setPlanLeaveWarning(false)
    setStep(next)
  }

  function update<K extends keyof ClinicalForm>(key: K, value: ClinicalForm[K]) {
    setForm({ ...form, [key]: value })
  }

  function navigateTabs(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? steps.length - 1 : (step + (event.key === 'ArrowRight' ? 1 : -1) + steps.length) % steps.length
    changeStep(next)
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
  }

  const draftLabel =
    draftState === 'saving' ? 'Salvando rascunho…'
    : draftState === 'saved' ? (draftOwnerName ? `Rascunho de ${draftOwnerName}` : 'Rascunho protegido salvo')
    : draftState === 'offline' ? 'Salvo localmente (offline)'
    : draftState === 'error' ? 'Salvo localmente (sem sincronizar)'
    : 'Rascunho automático'

  return <section className="panel evolution-panel">
    <div className="panel-heading evolution-heading flex flex-wrap items-start gap-3 sm:items-center">
      <div><span className="eyebrow">ATENDIMENTO CLÍNICO</span><h2>Nova evolução</h2><p>Registre os achados do atendimento em cinco etapas.</p></div>
      <div className="evolution-heading-meta"><span className="patient-context"><UserRound size={15} /><span>{patientName}</span><small>#{patientId}</small></span><span className="record-tag"><ShieldCheck size={15} /> Registro clínico</span><span className={`draft-status-chip ${draftState}`} role="status">{draftLabel}</span><button type="button" className="history-peek-button" disabled={!latestEvolution} onClick={() => setLatestOpen(true)}><History size={15} />{latestEvolution ? 'Ver última evolução' : 'Sem evolução anterior'}</button></div>
    </div>
    <div className="evolution-progress" aria-label={`Etapa ${step + 1} de ${steps.length}`}>
      <div className="evolution-progress-copy"><span>PROGRESSO DO REGISTRO</span><strong>Etapa {step + 1} de {steps.length}</strong></div>
      <div className="evolution-progress-track" aria-hidden="true"><span style={{ width: `${((step + 1) / steps.length) * 100}%` }} /></div>
      <div className="evolution-tabs" role="tablist" aria-label="Etapas da evolução clínica" onKeyDown={navigateTabs}>
        {steps.map((item, index) => <button key={item.title} type="button" role="tab" tabIndex={step === index ? 0 : -1} id={`evolution-tab-${index}`} aria-selected={step === index} aria-controls="evolution-panel-content" className={step === index ? 'active' : ''} onClick={() => changeStep(index)}>
          <span className="evolution-tab-number">{`0${index + 1}`}</span><span className="evolution-tab-title">{item.title}</span><span className="evolution-tab-mobile-title" aria-hidden="true">{item.mobileTitle}</span>
        </button>)}
      </div>
    </div>
      {step === 3 && <div className="evolution-care-plan" role="tabpanel" id="evolution-panel-content" aria-labelledby="evolution-tab-3">
        <CarePlanWorkspace plan={plan} versions={planVersions} draft={planDraft} setDraft={setPlanDraft} saving={savingPlan} onSave={onSavePlan} patientName={patientName} />
        {planLeaveWarning && (
          <div className="alert warning" role="alert" style={{ marginTop: 12 }}>
            <AlertTriangle size={16} />
            <span>Você alterou o Plano de Cuidado mas ainda não clicou em <strong>Salvar nova versão</strong>. Salve acima ou clique novamente em <strong>Próximo</strong> para avançar sem salvar o plano.</span>
          </div>
        )}
        <div className="form-footer evolution-footer"><span className="evolution-save-context">{planHasUnsavedChanges ? 'Há alterações não salvas no plano de cuidado.' : 'O plano é salvo como uma versão separada.'}</span><div className="evolution-actions"><button type="button" className="secondary" onClick={() => changeStep(2)}><ChevronLeft size={17} />Voltar</button><button type="button" className="primary" onClick={() => changeStep(4)}>Próximo<ChevronRight size={17} /></button></div></div>
      </div>}
      {step !== 3 && <form onSubmit={onSave}>
        <div className="evolution-step-content" id="evolution-panel-content" role="tabpanel" aria-labelledby={`evolution-tab-${step}`} key={step}>
        {step === 0 && <div className="form-section">
          <div className="vitals-section-heading"><div className="form-section-title"><span className="section-accent" aria-hidden="true" /><div><strong>Sinais vitais</strong><span>{steps[0]!.description}</span></div></div><div className="vitals-tip"><Info size={16} />Triagem automática ativa para todos os 6 sinais vitais.</div></div>
          <div className="vitals-grid">{([['pa','Pressão arterial','Registre a pressão sistólica e diastólica.','Ex.: 120/80','text',undefined,undefined,undefined,Stethoscope],['spo2','SpO₂','Saturação periférica de oxigênio.','Ex.: 97','number','%',0,100,Wind],['fc','Frequência cardíaca','Registre os batimentos por minuto.','Ex.: 72','number','bpm',20,260,HeartPulse],['temperatura','Temperatura','Registre a temperatura corporal.','Ex.: 36,5','number','°C',30,45,Thermometer],['fr','Frequência respiratória','Registre as incursões respiratórias.','Ex.: 16','number','irpm',4,80,Wind],['hgt','HGT','Registre a glicemia capilar.','Ex.: 110','number','mg/dL',20,900,Droplet]] as const).map(([key,label,description,placeholder,type,unit,minVal,maxVal,Icon]) => { const alert = vitalAlert(key, form[key]); return <label className={`input-field vital-field ${alert ? `has-vital-alert ${alert.level}` : ''}`} key={key}><span className="vital-card-heading"><span className="vital-icon"><Icon size={23} /></span><span className="vital-copy"><strong>{label}</strong><small>{description}</small></span></span><div className="input-with-unit"><input type={type} step={key === 'temperatura' ? '0.1' : undefined} min={minVal} max={maxVal} inputMode={key === 'pa' ? 'text' : key === 'temperatura' ? 'decimal' : 'numeric'} placeholder={placeholder} value={form[key]} aria-describedby={alert ? `alert-${key}` : undefined} onChange={event => update(key, event.target.value)} />{unit && <em>{unit}</em>}</div>{alert && <small className="vital-alert" id={`alert-${key}`} role="status"><Activity size={13} />{alert.message}</small>}</label> })}</div>
        </div>}
        {step === 1 && <div className="form-section">
          <div className="step-section-heading"><span className="step-section-icon"><Activity size={22} /></span><div><strong>Avaliação geral</strong><span>{steps[1]!.description}</span></div></div>
          <ChoiceFieldset legend="Nível de consciência" options={['Lúcido','Sonolento','Desorientado','Inconsciente']} value={form.consciencia} onChange={value => update('consciencia', value)} />
          <ChoiceFieldset legend="Condição geral" options={['Ótima','Boa','Regular','Crítica']} value={form.condicaoGeral} onChange={value => update('condicaoGeral', value)} />
          <ChoiceFieldset legend="Aspecto da pele" options={['Hidratada','Desidratada','Ictérica','Cianótica','Edema']} value={form.pele} onChange={value => onToggle('pele', value)} multiple />
          <label className="input-field full-field"><span>Observações da avaliação</span><textarea rows={3} value={form.observacoes} onChange={event => update('observacoes', event.target.value)} placeholder="Comportamento, queixas relatadas, intercorrências…" /></label>
        </div>}
        {step === 2 && <div className="form-section">
          <div className="step-section-heading"><span className="step-section-icon"><ShieldCheck size={22} /></span><div><strong>Pele e curativos</strong><span>{steps[2]!.description}</span></div></div>
          <ChoiceFieldset legend="Lesão por pressão (LPP)" options={['Não','Sim']} value={form.lpp} onChange={value => update('lpp', value)} />
          {form.lpp === 'Sim' && <div className="lpp-grid"><label className="input-field"><span>Localização</span><input value={form.localizacaoLpp} onChange={event => update('localizacaoLpp', event.target.value)} placeholder="Ex.: sacra, calcâneo" /></label><label className="input-field"><span>Grau</span><div className="select-wrap"><select value={form.grauLpp} onChange={event => update('grauLpp', event.target.value)}><option value="">Selecione o grau</option>{['Grau 1','Grau 2','Grau 3','Grau 4','Não classificável','Tissular profunda'].map(value => <option key={value}>{value}</option>)}</select><ChevronDown size={15} /></div></label></div>}
          <ChoiceFieldset legend="Cuidados realizados" options={['Limpeza','Cobertura','Desbridamento']} value={form.curativos} onChange={value => onToggle('curativos', value)} multiple />
          <label className="input-field full-field"><span>Outras lesões, quedas ou hematomas</span><textarea rows={2} value={form.lesoes} onChange={event => update('lesoes', event.target.value)} placeholder="Descreva localização e aspecto observado…" /></label>
        </div>}
        {step === 4 && <div className="form-section">
          <div className="step-section-heading"><span className="step-section-icon"><Star size={22} /></span><div><strong>Satisfação do contratante</strong><span>{steps[4]!.description}</span></div></div>
          <div className="clinical-ratings">{([['satisfacaoMonitoramentoComunicacao','Monitoramento & Comunicação'],['satisfacaoSuporteEnfermagem','Suporte da Enfermagem'],['satisfacaoCuidadoresDia','Equipe de Cuidadores (Dia)'],['satisfacaoCuidadoresNoite','Equipe de Cuidadores (Noite)']] as const).map(([key,label]) => <fieldset className="clinical-rating" key={key}><legend>{label}</legend><div className="clinical-rating-stars" role="radiogroup" aria-label={label}>{[1,2,3,4,5].map(value => <button type="button" key={value} role="radio" aria-checked={form[key] === value} aria-label={`${value} de 5 estrelas`} onClick={() => update(key, form[key] === value ? 0 : value)}><Star size={19} fill={form[key] >= value ? 'currentColor' : 'none'} /></button>)}</div></fieldset>)}</div>
          <label className="input-field full-field"><span>Comentário do contratante</span><textarea rows={2} value={form.satisfacao} onChange={event => update('satisfacao', event.target.value)} placeholder="Observações, elogios ou reclamações…" /></label>
        </div>}
      </div>
      <div className="form-footer evolution-footer"><span className="evolution-save-context">O registro será associado a {patientName}.</span><div className="evolution-actions">
        {step > 0 && <button type="button" className="secondary" onClick={() => changeStep(step - 1)}><ChevronLeft size={17} />Voltar</button>}
        {step < steps.length - 1 ? <button type="button" className="primary" onClick={() => changeStep(Math.min(step + 1, steps.length - 1))}>Próximo<ChevronRight size={17} /></button> : <button type="submit" className="primary" disabled={saving || draftState === 'loading'}>{saving ? 'Salvando…' : 'Salvar evolução'}<HeartPulse size={17} /></button>}
      </div></div>
      </form>}
      {latestOpen && latestEvolution && <div className="modal-backdrop history-peek-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setLatestOpen(false) }}><section className="history-peek-drawer" role="dialog" aria-modal="true" aria-labelledby="latest-evolution-title"><div className="modal-header"><div><span className="eyebrow">CONSULTA RÁPIDA · #{latestEvolution.EvolucaoId}</span><h2 id="latest-evolution-title">Última evolução</h2><p><Clock3 size={14} /> {new Date(latestEvolution.DataHora).toLocaleString('pt-BR')} · {latestEvolution.Enfermeira || 'Equipe clínica'}</p></div><button className="icon-button" onClick={() => setLatestOpen(false)} aria-label="Fechar consulta rápida"><X size={18} /></button></div><div className="history-peek-content"><h3>Sinais vitais</h3><div className="history-peek-vitals">{[['PA', latestEvolution.PressaoArterial], ['SpO₂', latestEvolution.Spo2 && `${latestEvolution.Spo2}%`], ['FC', latestEvolution.FrequenciaCardiaca], ['Temperatura', latestEvolution.Temperatura], ['FR', latestEvolution.FrequenciaRespiratoria], ['HGT', latestEvolution.Hgt]].filter(([, value]) => Boolean(value)).map(([label, value]) => <div key={String(label)}><small>{label}</small><strong>{value}</strong></div>)}</div><h3>Avaliação e conduta</h3><div className="history-peek-facts">{latestEvolution.Consciencia && <p><strong>Consciência</strong><span>{latestEvolution.Consciencia}</span></p>}{latestEvolution.CondicaoGeral && <p><strong>Condição geral</strong><span>{latestEvolution.CondicaoGeral}</span></p>}{parseStoredStringList(latestEvolution.Pele).length > 0 && <p><strong>Aspecto da pele</strong><span>{parseStoredStringList(latestEvolution.Pele).join(', ')}</span></p>}{latestEvolution.PossuiLpp === 'Sim' && <p><strong>LPP</strong><span>{[latestEvolution.LocalizacaoLpp, latestEvolution.GrauLpp].filter(Boolean).join(' · ') || 'Registrada'}</span></p>}{parseStoredStringList(latestEvolution.Curativos).length > 0 && <p><strong>Cuidados realizados</strong><span>{parseStoredStringList(latestEvolution.Curativos).join(', ')}</span></p>}{latestEvolution.Lesoes && <p><strong>Lesões</strong><span>{latestEvolution.Lesoes}</span></p>}{latestEvolution.Observacoes && <p><strong>Observações</strong><span>{latestEvolution.Observacoes}</span></p>}</div>{!latestEvolution.PressaoArterial && !latestEvolution.Spo2 && !latestEvolution.FrequenciaCardiaca && !latestEvolution.Temperatura && !latestEvolution.FrequenciaRespiratoria && !latestEvolution.Hgt && !latestEvolution.Consciencia && !latestEvolution.CondicaoGeral && !latestEvolution.Pele && !latestEvolution.Observacoes && <p className="history-peek-empty">Este registro não contém medidas ou observações para consulta rápida.</p>}</div><div className="modal-footer"><span>O preenchimento atual foi preservado.</span><button className="primary" onClick={() => setLatestOpen(false)}>Voltar ao registro</button></div></section></div>}
  </section>
}
