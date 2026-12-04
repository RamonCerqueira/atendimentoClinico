'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Check, ChevronDown, FileText, Plus, Search, ShieldAlert, Trash2, X } from 'lucide-react'

type PatientOption = { id: number; nome?: string; razao?: string; cpf_cnpj?: string | null; bairro?: string; data_nascimento?: string }
type Incident = { IntercorrenciaId: number; CodCli: number; NomePaciente?: string; Bairro?: string; Enfermeira?: string; Categoria: string; Gravidade: string; Relato: string; Conduta?: string; Encaminhamento?: string; Comunicados?: string; Desfecho?: string; Status: string; DataHora: string; ResolvidaEm?: string | null }
const categories = [['QUEDA', 'Queda'], ['ALTERACAO_CLINICA', 'Alteração clínica'], ['MEDICACAO', 'Medicação'], ['LESÃO', 'Lesão'], ['COMPORTAMENTO', 'Comportamento'], ['OUTRA', 'Outra']]
const severities = [['BAIXA', 'Baixa'], ['MODERADA', 'Moderada'], ['ALTA', 'Alta'], ['CRITICA', 'Crítica']]
const notifiedOptions = ['Família / Responsável', 'Médico assistente', 'Coordenação Cuida e Amor', 'SAMU / Emergência', 'Equipe de cuidadores']
const statusTabs = [
  ['ABERTA', 'Abertas'],
  ['EM_ACOMPANHAMENTO', 'Em acompanhamento'],
  ['RESOLVIDA', 'Resolvidas'],
  ['TODAS', 'Todas'],
] as const

async function api(path: string, init?: RequestInit) {
  const response = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) }, cache: 'no-store' })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.mensagem || 'Não foi possível completar a solicitação.')
  return result
}

export default function IntercurrenceWorkspace({ patients, initialPatientId, visitId, canDelete = false, onOpenMedicalRecord }: { patients: PatientOption[]; initialPatientId?: number | null; visitId?: number | null; isAdmin: boolean; canDelete?: boolean; onOpenMedicalRecord?: (codCli: number) => void }) {
  const [items, setItems] = useState<Incident[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [severityFilter, setSeverityFilter] = useState('TODAS')
  const [showForm, setShowForm] = useState(false)
  const [patientId, setPatientId] = useState(initialPatientId ? String(initialPatientId) : '')
  const [patientQuery, setPatientQuery] = useState('')
  const [patientMatchesData, setPatientMatchesData] = useState<PatientOption[]>([])
  const [selectedPatientOption, setSelectedPatientOption] = useState<PatientOption | null>(null)
  const [patientSearchLoading, setPatientSearchLoading] = useState(false)
  const [patientPickerOpen, setPatientPickerOpen] = useState(false)
  const [category, setCategory] = useState('')
  const [severity, setSeverity] = useState('MODERADA')
  const [relato, setRelato] = useState('')
  const [conduta, setConduta] = useState('')
  const [encaminhamento, setEncaminhamento] = useState('')
  const [saving, setSaving] = useState(false)
  const [statusFilter, setStatusFilter] = useState('ABERTA')
  const [outcomeModal, setOutcomeModal] = useState<{ item: Incident; targetStatus: 'EM_ACOMPANHAMENTO' | 'RESOLVIDA'; conduta: string; encaminhamento: string; comunicados: string[]; desfecho: string; saving: boolean } | null>(null)
  const patientsRef = useRef(patients)
  patientsRef.current = patients

  const selectedPatient = selectedPatientOption?.id.toString() === patientId ? selectedPatientOption : patients.find(patient => String(patient.id) === patientId) || patientMatchesData.find(patient => String(patient.id) === patientId)
  const patientMatches = patientMatchesData.slice(0, 7)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const result = await api('/api/atendimento-clinico/intercorrencias?status=TODAS')
      setItems(result.intercorrencias || [])
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível carregar os registros.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!initialPatientId) return
    setPatientId(String(initialPatientId))
    setSelectedPatientOption(patientsRef.current.find(patient => patient.id === initialPatientId) || null)
  }, [initialPatientId])

  useEffect(() => {
    const q = patientQuery.trim()
    const acceptsQuery = q.length >= 2 || /^\d{1,10}$/.test(q.replace(/^#/, ''))
    let current = true
    if (!acceptsQuery) { setPatientMatchesData([]); setPatientSearchLoading(false); return }
    setPatientMatchesData([])
    setPatientSearchLoading(true)
    const timer = window.setTimeout(() => {
      const now = new Date()
      const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      api(`/api/pacientes?data=${date}&limit=7&busca=${encodeURIComponent(q)}`)
        .then(result => { if (current) setPatientMatchesData(result.data || result.clientes || []) })
        .catch(() => { if (current) setPatientMatchesData([]) })
        .finally(() => { if (current) setPatientSearchLoading(false) })
    }, 250)
    return () => { current = false; window.clearTimeout(timer) }
  }, [patientQuery])

  const visible = useMemo(() => items.filter(item => {
    const statusOk = statusFilter === 'TODAS' || item.Status === statusFilter
    const sevOk = severityFilter === 'TODAS' || item.Gravidade === severityFilter
    const q = query.trim().toLocaleLowerCase('pt-BR')
    const queryOk = !q || `${item.NomePaciente || ''} ${item.CodCli} ${item.Categoria} ${item.Gravidade} ${item.Relato} ${item.Conduta || ''} ${item.Desfecho || ''}`.toLocaleLowerCase('pt-BR').includes(q)
    return statusOk && sevOk && queryOk
  }), [items, query, statusFilter, severityFilter])

  const openCount = items.filter(i => i.Status === 'ABERTA').length
  const trackingCount = items.filter(i => i.Status === 'EM_ACOMPANHAMENTO').length
  const resolvedCount = items.filter(i => i.Status === 'RESOLVIDA').length

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('')
    try {
      await api('/api/atendimento-clinico/intercorrencias', { method: 'POST', body: JSON.stringify({ codCli: Number(patientId), visitaId: visitId || null, categoria: category, gravidade: severity, relato, conduta, encaminhamento }) })
      setNotice('Intercorrência registrada e vinculada ao histórico clínico.')
      setShowForm(false); setCategory(''); setSeverity('MODERADA'); setRelato(''); setConduta(''); setEncaminhamento(''); setPatientId(''); setPatientQuery(''); setSelectedPatientOption(null)
      await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível registrar a intercorrência.') }
    finally { setSaving(false) }
  }

  function openOutcomeModal(item: Incident, targetStatus: 'EM_ACOMPANHAMENTO' | 'RESOLVIDA') {
    const existingNotified = String(item.Comunicados || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
    setOutcomeModal({
      item,
      targetStatus,
      conduta: item.Conduta || '',
      encaminhamento: item.Encaminhamento || '',
      comunicados: existingNotified,
      desfecho: item.Desfecho || '',
      saving: false,
    })
  }

  async function submitOutcomeModal(event: React.FormEvent) {
    event.preventDefault()
    if (!outcomeModal) return
    setOutcomeModal(cur => cur ? { ...cur, saving: true } : null)
    setError(''); setNotice('')
    try {
      await api(`/api/atendimento-clinico/intercorrencias/${outcomeModal.item.IntercorrenciaId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: outcomeModal.targetStatus,
          conduta: outcomeModal.conduta.trim() || undefined,
          encaminhamento: outcomeModal.encaminhamento.trim() || undefined,
          comunicados: outcomeModal.comunicados.join(', ') || undefined,
          desfecho: outcomeModal.desfecho.trim() || undefined,
        }),
      })
      setNotice(outcomeModal.targetStatus === 'RESOLVIDA' ? 'Intercorrência resolvida com desfecho registrado.' : 'Acompanhamento e conduta atualizados.')
      setOutcomeModal(null)
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar o acompanhamento.')
      setOutcomeModal(cur => cur ? { ...cur, saving: false } : null)
    }
  }

  async function removeIncident(item: Incident) {
    const motivo = window.prompt(`Motivo da exclusão desta intercorrência de ${item.NomePaciente || `Idoso #${item.CodCli}`} (opcional — ficará arquivada na auditoria):`, '')
    if (motivo === null) return
    setError(''); setNotice('')
    try {
      await api(`/api/atendimento-clinico/intercorrencias/${item.IntercorrenciaId}`, {
        method: 'DELETE',
        body: JSON.stringify({ motivo: motivo.trim() || undefined }),
      })
      setNotice('Intercorrência arquivada na auditoria.')
      await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível excluir a intercorrência.') }
  }

  return (
    <section className="intercurrence-workspace">
      <div className="page-heading">
        <div>
          <span className="eyebrow">SEGURANÇA DO CUIDADO</span>
          <h1>Intercorrências</h1>
          <p>Registre alterações relevantes, condutas e encaminhamentos junto ao histórico do idoso.</p>
        </div>
        <button type="button" onClick={() => setShowForm(value => !value)} className={showForm ? 'secondary' : 'primary'}>
          {showForm ? <><X size={16} />Fechar formulário</> : <><Plus size={17} />Nova intercorrência</>}
        </button>
      </div>

      {(error || notice) && (
        <div role={error ? 'alert' : 'status'} className={`toast ${error ? 'toast-error' : ''}`} style={{ position: 'static', width: '100%' }}>
          {error ? <ShieldAlert size={16} /> : <Check size={16} />}
          <span className="flex-1">{error || notice}</span>
          <button type="button" onClick={() => { setError(''); setNotice('') }} aria-label="Fechar mensagem"><X size={15} /></button>
        </div>
      )}

      <div className="pending-kpi-bar" role="group" aria-label="Resumo por status de intercorrência">
        <button type="button" className={`pending-kpi-card ${statusFilter === 'ABERTA' ? 'active' : ''}`} onClick={() => setStatusFilter('ABERTA')}>
          <span className="kpi-dot kpi-brand" />
          <div><small>Abertas</small><strong>{openCount}</strong></div>
        </button>
        <button type="button" className={`pending-kpi-card ${statusFilter === 'EM_ACOMPANHAMENTO' ? 'active' : ''}`} onClick={() => setStatusFilter('EM_ACOMPANHAMENTO')}>
          <span className="kpi-dot kpi-amber" />
          <div><small>Em acompanhamento</small><strong>{trackingCount}</strong></div>
        </button>
        <button type="button" className={`pending-kpi-card ${statusFilter === 'RESOLVIDA' ? 'active' : ''}`} onClick={() => setStatusFilter('RESOLVIDA')}>
          <span className="kpi-dot kpi-teal" />
          <div><small>Resolvidas</small><strong>{resolvedCount}</strong></div>
        </button>
        <button type="button" className={`pending-kpi-card ${statusFilter === 'TODAS' ? 'active' : ''}`} onClick={() => setStatusFilter('TODAS')}>
          <span className="kpi-dot kpi-neutral" />
          <div><small>Total registradas</small><strong>{items.length}</strong></div>
        </button>
      </div>

      {showForm && (
        <form onSubmit={submit} className="panel incident-form-panel">
          <div className="panel-heading">
            <div>
              <h2>Registrar intercorrência</h2>
              <p>O registro ficará identificado com seu usuário e horário de inclusão.</p>
            </div>
          </div>
          <div className="incident-form-body">
            <div className="incident-form-grid">
              <div className="relative incident-form-full">
                <label className="input-field">
                  <span>Idoso *</span>
                  <div className="pending-search-box">
                    <Search size={16} aria-hidden="true" />
                    <input
                      id="incident-patient"
                      value={selectedPatient ? `${selectedPatient.nome || selectedPatient.razao} · #${selectedPatient.id}` : patientQuery}
                      onChange={event => { setPatientId(''); setSelectedPatientOption(null); setPatientQuery(event.target.value); setPatientPickerOpen(true) }}
                      onFocus={() => setPatientPickerOpen(true)}
                      onBlur={() => window.setTimeout(() => setPatientPickerOpen(false), 140)}
                      placeholder="Pesquise por nome, código ou CPF"
                      autoComplete="off"
                      required={!patientId}
                    />
                    {(selectedPatient || patientQuery) && (
                      <button type="button" className="pending-clear-btn" onMouseDown={e => e.preventDefault()} onClick={() => { setPatientId(''); setSelectedPatientOption(null); setPatientQuery('') }} aria-label="Limpar idoso">
                        <X size={15} />
                      </button>
                    )}
                  </div>
                </label>
                {patientPickerOpen && patientQuery && (
                  <div className="incident-patient-dropdown">
                    {patientMatches.map(patient => (
                      <button
                        key={patient.id}
                        type="button"
                        onMouseDown={event => event.preventDefault()}
                        onClick={() => { setPatientId(String(patient.id)); setSelectedPatientOption(patient); setPatientQuery(''); setPatientPickerOpen(false) }}
                        className="incident-patient-option"
                      >
                        <strong>{patient.nome || patient.razao} · #{patient.id}</strong>
                        <small>{patient.bairro || 'Bairro não informado'}{patient.cpf_cnpj ? ` · ${patient.cpf_cnpj}` : ''}</small>
                      </button>
                    ))}
                    {!patientMatches.length && (
                      <p className="incident-dropdown-empty">{patientSearchLoading ? 'Pesquisando idosos com escala ativa…' : 'Nenhum idoso com escala ativa encontrado.'}</p>
                    )}
                  </div>
                )}
              </div>
              <label className="input-field">
                <span>Tipo *</span>
                <div className="select-wrap">
                  <select value={category} onChange={event => setCategory(event.target.value)} required>
                    <option value="">Selecione o tipo</option>
                    {categories.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                  </select>
                  <ChevronDown size={15} />
                </div>
              </label>
              <label className="input-field">
                <span>Gravidade *</span>
                <div className="select-wrap">
                  <select value={severity} onChange={event => setSeverity(event.target.value)} required>
                    {severities.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                  </select>
                  <ChevronDown size={15} />
                </div>
              </label>
              <label className="input-field incident-form-full">
                <span>Relato observado *</span>
                <textarea value={relato} onChange={event => setRelato(event.target.value)} minLength={5} maxLength={10000} rows={4} required placeholder="Descreva o que foi observado, incluindo horário aproximado e contexto relevante." />
              </label>
              <label className="input-field">
                <span>Conduta adotada</span>
                <textarea value={conduta} onChange={event => setConduta(event.target.value)} maxLength={10000} rows={3} placeholder="Ações realizadas e monitoramento recomendado." />
              </label>
              <label className="input-field">
                <span>Encaminhamento</span>
                <textarea value={encaminhamento} onChange={event => setEncaminhamento(event.target.value)} maxLength={300} rows={3} placeholder="Serviço, profissional ou familiar contatado." />
              </label>
            </div>
            <footer className="incident-form-footer">
              <button type="button" onClick={() => setShowForm(false)} className="secondary">Cancelar</button>
              <button disabled={saving || !patientId} className="primary">
                {saving ? 'Salvando…' : <><Check size={16} />Registrar intercorrência</>}
              </button>
            </footer>
          </div>
        </form>
      )}

      <div className="panel pending-toolbar-panel">
        <div className="pending-search-row">
          <div className="pending-search-box">
            <Search size={16} aria-hidden="true" />
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar por idoso, tipo ou relato" aria-label="Buscar intercorrências" />
            {query && (
              <button type="button" className="pending-clear-btn" onClick={() => setQuery('')} aria-label="Limpar busca">
                <X size={15} />
              </button>
            )}
          </div>
          <span className="report-count">{visible.length} {visible.length === 1 ? 'registro' : 'registros'}</span>
        </div>
        <div className="pending-type-pills" role="tablist" aria-label="Filtrar status de intercorrência">
          {statusTabs.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={statusFilter === key} className={statusFilter === key ? 'active' : ''} onClick={() => setStatusFilter(key)}>
              {label}
            </button>
          ))}
          <select
            className="incident-severity-filter"
            aria-label="Filtrar por gravidade"
            value={severityFilter}
            onChange={e => setSeverityFilter(e.target.value)}
          >
            <option value="TODAS">Todas gravidades</option>
            {severities.map(([k, l]) => <option key={k} value={k}>Gravidade: {l}</option>)}
          </select>
        </div>
      </div>

      <section className="panel pending-list-panel">
        {loading ? (
          <div className="empty-state"><span className="spinner" />Carregando histórico…</div>
        ) : !visible.length ? (
          <div className="pending-empty-state">
            <div className="pending-empty-icon" style={{ background: 'var(--amber-pale)', color: '#9a6520' }}>
              <AlertTriangle size={22} />
            </div>
            <h2>Nenhuma intercorrência neste filtro</h2>
            <p>Os registros em aberto aparecem aqui para acompanhamento.</p>
          </div>
        ) : (
          visible.map(item => {
            const sevTone = item.Gravidade === 'CRITICA' || item.Gravidade === 'ALTA' ? 'danger' : item.Gravidade === 'MODERADA' ? 'amber' : 'teal'
            return (
              <article key={item.IntercorrenciaId} className="incident-card">
                <div className="incident-card-main">
                  <div className="incident-card-badges">
                    <span className={`pending-badge tone-${sevTone}`}>{item.Gravidade}</span>
                    <span className="pending-badge tone-blue">{item.Categoria.replaceAll('_', ' ')}</span>
                    <time>{new Date(item.DataHora).toLocaleString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>
                  </div>
                  <h3>{item.NomePaciente || `Idoso #${item.CodCli}`} <small>· #{item.CodCli}</small></h3>
                  <p className="incident-relato">{item.Relato}</p>
                  {(item.Conduta || item.Encaminhamento || item.Comunicados || item.Desfecho) && (
                    <div className="incident-notes">
                      {item.Conduta && <p><strong>Conduta:</strong> {item.Conduta}</p>}
                      {item.Encaminhamento && <p><strong>Encaminhamento:</strong> {item.Encaminhamento}</p>}
                      {item.Comunicados && <p><strong>Comunicados:</strong> {item.Comunicados}</p>}
                      {item.Desfecho && <p><strong>Desfecho:</strong> {item.Desfecho}</p>}
                    </div>
                  )}
                  <p className="incident-meta">
                    Registrado por {item.Enfermeira || 'equipe clínica'}{item.Bairro ? ` · ${item.Bairro}` : ''}
                  </p>
                </div>
                <div className="incident-card-actions">
                  {onOpenMedicalRecord && (
                    <button type="button" className="btn-pastel-confirm small" onClick={() => onOpenMedicalRecord(item.CodCli)}>
                      <FileText size={13} />Prontuário 360°
                    </button>
                  )}
                  {item.Status !== 'RESOLVIDA' && (
                    <>
                      <button type="button" onClick={() => openOutcomeModal(item, item.Status === 'ABERTA' ? 'EM_ACOMPANHAMENTO' : 'RESOLVIDA')} className="secondary small">
                        {item.Status === 'ABERTA' ? 'Acompanhar' : 'Marcar resolvida'}
                      </button>
                      {item.Status === 'ABERTA' && (
                        <button type="button" onClick={() => openOutcomeModal(item, 'RESOLVIDA')} className="primary small">
                          <Check size={14} />Resolver
                        </button>
                      )}
                    </>
                  )}
                  {canDelete && (
                    <button type="button" onClick={() => void removeIncident(item)} className="danger-ghost-btn" title="Excluir intercorrência">
                      <Trash2 size={14} />Excluir
                    </button>
                  )}
                </div>
              </article>
            )
          })
        )}
      </section>

      {outcomeModal && (
        <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !outcomeModal.saving) setOutcomeModal(null) }}>
          <section className="booking-modal" role="dialog" aria-modal="true" aria-labelledby="outcome-modal-title">
            <div className="modal-header">
              <div>
                <span className="eyebrow">ACOMPANHAMENTO DE INTERCORRÊNCIA</span>
                <h2 id="outcome-modal-title">{outcomeModal.targetStatus === 'RESOLVIDA' ? 'Registrar desfecho e resolver' : 'Atualizar acompanhamento'}</h2>
                <p>{outcomeModal.item.NomePaciente || `Idoso #${outcomeModal.item.CodCli}`} · {outcomeModal.item.Categoria.replaceAll('_', ' ')}</p>
              </div>
              <button type="button" className="icon-button" onClick={() => !outcomeModal.saving && setOutcomeModal(null)} aria-label="Fechar"><X size={18} /></button>
            </div>
            <form onSubmit={submitOutcomeModal} className="access-modal-form">
              <div className="regularize-quick-reasons">
                <span>Quem foi comunicado?</span>
                <div>
                  {notifiedOptions.map(person => {
                    const active = outcomeModal.comunicados.includes(person)
                    return (
                      <button
                        key={person}
                        type="button"
                        className={`regularize-chip ${active ? 'active' : ''}`}
                        onClick={() => setOutcomeModal(cur => cur ? {
                          ...cur,
                          comunicados: active ? cur.comunicados.filter(x => x !== person) : [...cur.comunicados, person],
                        } : null)}
                      >
                        {active ? '✓ ' : ''}{person}
                      </button>
                    )
                  })}
                </div>
              </div>
              <label className="input-field">
                <span>Conduta atualizada</span>
                <textarea rows={2} value={outcomeModal.conduta} onChange={e => setOutcomeModal(cur => cur ? { ...cur, conduta: e.target.value } : null)} placeholder="Ações clínicas executadas…" />
              </label>
              <label className="input-field">
                <span>Encaminhamento</span>
                <input value={outcomeModal.encaminhamento} maxLength={300} onChange={e => setOutcomeModal(cur => cur ? { ...cur, encaminhamento: e.target.value } : null)} placeholder="Ex.: Pronto-socorro, consulta médica, observação domiciliar…" />
              </label>
              <label className="input-field">
                <span>{outcomeModal.targetStatus === 'RESOLVIDA' ? 'Desfecho final *' : 'Evolução do acompanhamento'}</span>
                <textarea
                  rows={3}
                  required={outcomeModal.targetStatus === 'RESOLVIDA'}
                  value={outcomeModal.desfecho}
                  onChange={e => setOutcomeModal(cur => cur ? { ...cur, desfecho: e.target.value } : null)}
                  placeholder="Descreva o quadro atual do paciente e o desfecho da intercorrência…"
                />
              </label>
              <div className="modal-footer">
                <button type="button" className="secondary" disabled={outcomeModal.saving} onClick={() => setOutcomeModal(null)}>Cancelar</button>
                <button type="submit" className="primary" disabled={outcomeModal.saving}>
                  <Check size={16} />{outcomeModal.saving ? 'Salvando…' : outcomeModal.targetStatus === 'RESOLVIDA' ? 'Confirmar resolução' : 'Salvar acompanhamento'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  )
}
