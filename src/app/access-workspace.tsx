'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, KeyRound, Lock, RefreshCw, Search, ShieldCheck, Trash2, UserCheck, UsersRound, X } from 'lucide-react'

type SegmentOption = { id: number; nome: string }
type ProfessionalRow = {
  codCli: number; nome: string; cpf: string | null; email: string | null; telefone: string | null
  bairro: string | null; codSeg: number | null; segmento: string
  codUsu: number | null; usuario: string | null; emailAcesso: string | null; perfil: string | null
  habilitada: boolean; podeExcluir: boolean; isOtavio: boolean; temSenha: boolean
  nomeCompleto?: string | null; coren?: string | null; categoriaProfissional?: string | null
}
type SystemUserRow = {
  codUsu: number; usuario: string; email: string | null; perfil: string | null
  op106: string | null; habilitada: boolean; podeExcluir: boolean; isOtavio: boolean
  temSenha: boolean; codCli: number | null
  nomeCompleto?: string | null; coren?: string | null; categoriaProfissional?: string | null
}
type AccessSummary = { habilitadas: number; totalEnfermagem: number; totalUsuariosSenha: number }

type ModalTarget =
  | { mode: 'existing'; codUsu: number; codCli: number | null; nome: string; usuario: string; email: string; perfil: string | null; habilitada: boolean; podeExcluir: boolean; isOtavio: boolean }
  | { mode: 'create'; codCli: number; nome: string; usuario: string; email: string; habilitada: boolean; podeExcluir: boolean }

function suggestUsername(fullName: string) {
  const parts = fullName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean)
  if (!parts.length) return ''
  if (parts.length === 1) return parts[0]!.slice(0, 20)
  const two = `${parts[0]} ${parts[1]}`
  return (two.length <= 20 ? two : parts[0]!).slice(0, 20)
}

function StatusSwitch({
  checked,
  onChange,
  disabled = false,
  label,
  tone = 'teal',
  activeText = 'Ativo',
  inactiveText = 'Inativo',
}: {
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
  label: string
  tone?: 'teal' | 'danger' | 'brand'
  activeText?: string
  inactiveText?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={`${label}: ${checked ? activeText : inactiveText}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`access-switch tone-${tone} ${checked ? 'is-on' : 'is-off'}`}
    >
      <span className="access-switch-track" aria-hidden="true">
        <span className="access-switch-thumb" />
      </span>
      <span className="access-switch-state">{checked ? activeText : inactiveText}</span>
    </button>
  )
}

export default function AccessWorkspace({ onAccessChanged }: { onAccessChanged?: () => void } = {}) {
  const [tab, setTab] = useState<'profissionais' | 'usuarios'>('profissionais')
  const [segmento, setSegmento] = useState('10')
  const [busca, setBusca] = useState('')
  const [userSearch, setUserSearch] = useState('')
  const [segmentos, setSegmentos] = useState<SegmentOption[]>([])
  const [resumo, setResumo] = useState<AccessSummary>({ habilitadas: 0, totalEnfermagem: 0, totalUsuariosSenha: 0 })
  const [profissionais, setProfissionais] = useState<ProfessionalRow[]>([])
  const [usuarios, setUsuarios] = useState<SystemUserRow[]>([])
  const [podeGerenciarExclusao, setPodeGerenciarExclusao] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busyCodUsu, setBusyCodUsu] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [modal, setModal] = useState<ModalTarget | null>(null)
  const [formUsuario, setFormUsuario] = useState('')
  const [formEmail, setFormEmail] = useState('')
  const [formNomeCompleto, setFormNomeCompleto] = useState('')
  const [formCoren, setFormCoren] = useState('')
  const [formCategoria, setFormCategoria] = useState('Enfermeira(o)')
  const [formHabilitada, setFormHabilitada] = useState(true)
  const [formPodeExcluir, setFormPodeExcluir] = useState(false)
  const [changePassword, setChangePassword] = useState(false)
  const [formSenha, setFormSenha] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async (seg: string, q: string) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ segmento: seg })
      if (q.trim()) params.set('busca', q.trim())
      const response = await fetch(`/api/atendimento-clinico/acessos?${params.toString()}`, { cache: 'no-store' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.mensagem || 'Não foi possível carregar os acessos.')
      setSegmentos(data.segmentos || [])
      setResumo(data.resumo || { habilitadas: 0, totalEnfermagem: 0, totalUsuariosSenha: 0 })
      setProfissionais(data.profissionais || [])
      setUsuarios(data.usuarios || [])
      setPodeGerenciarExclusao(Boolean(data.podeGerenciarExclusao))
      setError('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível carregar os acessos.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(segmento, busca) }, 240)
    return () => window.clearTimeout(timer)
  }, [segmento, busca, load])

  function openProfessionalModal(row: ProfessionalRow) {
    setError(''); setNotice('')
    if (row.codUsu) {
      setModal({
        mode: 'existing',
        codUsu: row.codUsu,
        codCli: row.codCli,
        nome: row.nome,
        usuario: row.usuario || `Usuário ${row.codUsu}`,
        email: row.emailAcesso || row.email || '',
        perfil: row.perfil,
        habilitada: row.habilitada,
        podeExcluir: row.podeExcluir,
        isOtavio: row.isOtavio,
      })
      setFormUsuario(row.usuario || '')
      setFormEmail(row.emailAcesso || row.email || '')
      setFormNomeCompleto(row.nomeCompleto || row.nome || '')
      setFormCoren(row.coren || '')
      setFormCategoria(row.categoriaProfissional || 'Enfermeira(o)')
      setFormHabilitada(Boolean(row.habilitada))
      setFormPodeExcluir(row.podeExcluir)
      setChangePassword(false)
      setFormSenha('')
    } else {
      const suggested = suggestUsername(row.nome)
      setModal({
        mode: 'create',
        codCli: row.codCli,
        nome: row.nome,
        usuario: suggested,
        email: (row.email || '').slice(0, 40),
        habilitada: true,
        podeExcluir: false,
      })
      setFormUsuario(suggested)
      setFormEmail((row.email || '').slice(0, 40))
      setFormNomeCompleto(row.nome || '')
      setFormCoren('')
      setFormCategoria('Enfermeira(o)')
      setFormHabilitada(true)
      setFormPodeExcluir(false)
      setChangePassword(true)
      setFormSenha('')
    }
  }

  function openUserModal(u: SystemUserRow) {
    setError(''); setNotice('')
    setModal({
      mode: 'existing',
      codUsu: u.codUsu,
      codCli: u.codCli,
      nome: u.usuario,
      usuario: u.usuario,
      email: u.email || '',
      perfil: u.perfil,
      habilitada: u.habilitada,
      podeExcluir: u.podeExcluir,
      isOtavio: u.isOtavio,
    })
    setFormUsuario(u.usuario)
    setFormEmail(u.email || '')
    setFormNomeCompleto(u.nomeCompleto || '')
    setFormCoren(u.coren || '')
    setFormCategoria(u.categoriaProfissional || 'Enfermeira(o)')
    setFormHabilitada(u.habilitada)
    setFormPodeExcluir(u.podeExcluir)
    setChangePassword(false)
    setFormSenha('')
  }

  async function quickUpdateAccess(codUsu: number, codCli: number | null, patch: { habilitada?: boolean; podeExcluir?: boolean }) {
    setError(''); setNotice(''); setBusyCodUsu(codUsu)
    try {
      const response = await fetch('/api/atendimento-clinico/acessos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codUsu, codCli, ...patch }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.mensagem || 'Não foi possível atualizar o acesso.')
      setNotice(data.mensagem || 'Acesso atualizado.')
      await load(segmento, busca)
      onAccessChanged?.()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível atualizar o acesso.')
    } finally {
      setBusyCodUsu(null)
    }
  }

  async function handleSaveModal(event: React.FormEvent) {
    event.preventDefault()
    if (!modal) return
    if ((modal.mode === 'create' || changePassword) && !/^\d{4}$/.test(formSenha)) {
      setError('A senha deve conter exatamente 4 dígitos numéricos.')
      return
    }
    setSaving(true); setError(''); setNotice('')
    try {
      const payload = modal.mode === 'existing'
        ? {
            codUsu: modal.codUsu,
            codCli: modal.codCli,
            habilitada: formHabilitada,
            nomeCompleto: formNomeCompleto.trim().slice(0, 120),
            coren: formCoren.trim().toUpperCase().slice(0, 40),
            categoriaProfissional: formCategoria.trim().slice(0, 60),
            ...(podeGerenciarExclusao ? { podeExcluir: modal.isOtavio ? true : formPodeExcluir } : {}),
            senha: changePassword ? formSenha : '',
          }
        : {
            codCli: modal.codCli,
            usuario: formUsuario.trim().slice(0, 20),
            email: formEmail.trim().slice(0, 40),
            nomeCompleto: formNomeCompleto.trim().slice(0, 120),
            coren: formCoren.trim().toUpperCase().slice(0, 40),
            categoriaProfissional: formCategoria.trim().slice(0, 60),
            habilitada: formHabilitada,
            ...(podeGerenciarExclusao ? { podeExcluir: formPodeExcluir } : {}),
            senha: formSenha,
          }
      const response = await fetch('/api/atendimento-clinico/acessos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.mensagem || 'Não foi possível salvar o acesso.')
      setNotice(data.mensagem || 'Acesso salvo com sucesso.')
      setModal(null)
      await load(segmento, busca)
      onAccessChanged?.()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível salvar o acesso.')
    } finally {
      setSaving(false)
    }
  }

  const filteredUsers = usuarios.filter(u => {
    const q = userSearch.trim().toLowerCase()
    if (!q) return true
    return `${u.usuario} ${u.email || ''} ${u.codUsu} ${u.perfil || ''}`.toLowerCase().includes(q)
  })

  return (
    <section className="access-workspace">
      <div className="page-heading">
        <div>
          <span className="eyebrow">CONTROLE DE ACESSOS · OP106</span>
          <h1>Acessos</h1>
          <p>Ative ou inative enfermeiras para visitas clínicas e gerencie permissões direto na tabela Senha.</p>
        </div>
        <button type="button" className="secondary" onClick={() => void load(segmento, busca)} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'spin-icon' : ''} />Atualizar
        </button>
      </div>

      {(error || notice) && (
        <div role={error ? 'alert' : 'status'} className={`toast ${error ? 'toast-error' : ''}`} style={{ position: 'static', width: '100%' }}>
          {error ? <X size={16} /> : <Check size={16} />}
          <span className="flex-1">{error || notice}</span>
          <button type="button" onClick={() => { setError(''); setNotice('') }} aria-label="Fechar mensagem"><X size={15} /></button>
        </div>
      )}

      <div className="pending-kpi-bar access-kpi-bar">
        <button type="button" className={`pending-kpi-card ${tab === 'usuarios' ? 'active' : ''}`} onClick={() => setTab('usuarios')}>
          <span className="kpi-dot kpi-brand" />
          <div><small>Habilitadas (Op106)</small><strong>{resumo.habilitadas}</strong></div>
        </button>
        <button type="button" className={`pending-kpi-card ${tab === 'profissionais' && segmento === '10' ? 'active' : ''}`} onClick={() => { setTab('profissionais'); setSegmento('10') }}>
          <span className="kpi-dot kpi-teal" />
          <div><small>Enfermagem ativa</small><strong>{resumo.totalEnfermagem}</strong></div>
        </button>
        <button type="button" className="pending-kpi-card" onClick={() => setTab('usuarios')}>
          <span className="kpi-dot kpi-neutral" />
          <div><small>Logins na tabela Senha</small><strong>{resumo.totalUsuariosSenha}</strong></div>
        </button>
      </div>

      <nav className="report-subnav" aria-label="Modo de gestão de acessos">
        <button type="button" className={tab === 'profissionais' ? 'active' : ''} onClick={() => setTab('profissionais')}>
          <UserCheck size={16} />Profissionais (Segmentos)
        </button>
        <button type="button" className={tab === 'usuarios' ? 'active' : ''} onClick={() => setTab('usuarios')}>
          <KeyRound size={16} />Usuários cadastrados ({usuarios.length})
        </button>
      </nav>

      {tab === 'profissionais' && (
        <>
          <div className="panel pending-toolbar-panel">
            <div className="access-filters-row">
              <div className="pending-search-box">
                <Search size={16} aria-hidden="true" />
                <input
                  id="access-prof-search"
                  aria-label="Buscar profissional por nome, CPF, código ou bairro"
                  placeholder="Buscar por nome, CPF, e-mail, bairro ou código"
                  value={busca}
                  onChange={e => setBusca(e.target.value)}
                />
                {busca && <button type="button" className="pending-clear-btn" onClick={() => setBusca('')} aria-label="Limpar busca"><X size={15} /></button>}
              </div>
              <label className="access-segment-select">
                <span>Segmento</span>
                <select id="access-segment-filter" value={segmento} onChange={e => setSegmento(e.target.value)}>
                  {segmentos.map(seg => <option key={seg.id} value={String(seg.id)}>{seg.nome}{seg.id === 10 ? ' (Prioridade)' : ''}</option>)}
                  <option value="todos">Todos os segmentos</option>
                </select>
              </label>
            </div>
          </div>

          <section className="panel pending-list-panel">
            {loading ? (
              <div className="empty-state"><span className="spinner" />Carregando profissionais…</div>
            ) : !profissionais.length ? (
              <div className="pending-empty-state">
                <div className="pending-empty-icon"><UsersRound size={22} /></div>
                <h2>Nenhuma profissional encontrada</h2>
                <p>Altere o segmento ou refine o termo de busca acima.</p>
              </div>
            ) : (
              profissionais.map(row => (
                <article key={row.codCli} className="access-row">
                  <div className="access-row-main">
                    <div className="access-row-top">
                      <strong>{row.nome}</strong>
                      <span className={`pending-badge ${row.habilitada ? 'tone-teal' : row.codUsu ? 'tone-blue' : 'tone-amber'}`}>
                        {row.habilitada ? 'Ativo · Op106' : row.codUsu ? 'Inativo · Possui login' : 'Sem login'}
                      </span>
                      <span className="pending-badge tone-brand">{row.segmento}</span>
                      {row.podeExcluir && <span className="pending-badge tone-danger">Pode excluir</span>}
                    </div>
                    <p className="access-row-sub">
                      Código #{row.codCli}
                      {row.bairro ? ` · ${row.bairro}` : ''}
                      {row.email ? ` · ${row.email}` : ''}
                      {row.usuario ? ` · Login: ${row.usuario}` : ''}
                      {row.perfil ? ` (Perfil ${row.perfil})` : ''}
                    </p>
                  </div>
                  <div className="access-row-actions">
                    {row.codUsu && (
                      <div className="access-switch-chip">
                        <small>Visitas</small>
                        <StatusSwitch
                          checked={row.habilitada}
                          disabled={busyCodUsu === row.codUsu}
                          label={`Visitas clínicas de ${row.nome}`}
                          onChange={next => void quickUpdateAccess(row.codUsu!, row.codCli, { habilitada: next })}
                        />
                      </div>
                    )}
                    <button type="button" className={row.codUsu ? 'secondary small' : 'primary small'} onClick={() => openProfessionalModal(row)}>
                      <KeyRound size={14} />{row.codUsu ? 'Gerenciar' : 'Habilitar acesso'}
                    </button>
                  </div>
                </article>
              ))
            )}
          </section>
        </>
      )}

      {tab === 'usuarios' && (
        <>
          <div className="panel pending-toolbar-panel">
            <div className="pending-search-row">
              <div className="pending-search-box">
                <Search size={16} aria-hidden="true" />
                <input
                  id="access-user-search"
                  aria-label="Filtrar usuários cadastrados na tabela Senha"
                  placeholder="Filtrar por usuário, e-mail ou código"
                  value={userSearch}
                  onChange={e => setUserSearch(e.target.value)}
                />
                {userSearch && <button type="button" className="pending-clear-btn" onClick={() => setUserSearch('')} aria-label="Limpar busca"><X size={15} /></button>}
              </div>
              <span className="report-count"><ShieldCheck size={14} />{filteredUsers.length} usuários</span>
            </div>
          </div>

          <section className="panel pending-list-panel">
            {filteredUsers.map(u => (
              <article key={u.codUsu} className="access-row">
                <div className="access-row-main">
                  <div className="access-row-top">
                    <strong>{u.usuario}</strong>
                    <span className={`pending-badge ${u.habilitada ? 'tone-teal' : 'tone-amber'}`}>
                      {u.habilitada ? 'Ativo · Op106 = X' : 'Inativo'}
                    </span>
                    {u.perfil && <span className="pending-badge tone-blue">Perfil {u.perfil}</span>}
                    {u.podeExcluir && (
                      <span className="pending-badge tone-danger">
                        <Trash2 size={11} style={{ marginRight: 4 }} />{u.isOtavio ? 'Exclusão Master' : 'Pode excluir'}
                      </span>
                    )}
                  </div>
                  <p className="access-row-sub">
                    CodUsu #{u.codUsu}
                    {u.email ? ` · ${u.email}` : ''}
                    {u.temSenha ? ' · Senha configurada' : ' · Sem senha definida'}
                  </p>
                </div>
                <div className="access-row-actions">
                  <div className="access-switch-chip">
                    <small>Visitas</small>
                    <StatusSwitch
                      checked={u.habilitada}
                      disabled={busyCodUsu === u.codUsu}
                      label={`Visitas clínicas de ${u.usuario}`}
                      onChange={next => void quickUpdateAccess(u.codUsu, u.codCli, { habilitada: next })}
                    />
                  </div>
                  {podeGerenciarExclusao && (
                    <div className="access-switch-chip">
                      <small>Excluir</small>
                      <StatusSwitch
                        checked={u.podeExcluir}
                        disabled={u.isOtavio || busyCodUsu === u.codUsu}
                        tone="danger"
                        label={`Permissão de excluir registros para ${u.usuario}`}
                        onChange={next => void quickUpdateAccess(u.codUsu, u.codCli, { podeExcluir: next })}
                      />
                    </div>
                  )}
                  <button type="button" className="secondary small" onClick={() => openUserModal(u)}>
                    <Lock size={14} />Senha / Opções
                  </button>
                </div>
              </article>
            ))}
          </section>
        </>
      )}

      {modal && (
        <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setModal(null) }}>
          <section className="booking-modal" role="dialog" aria-modal="true" aria-labelledby="access-modal-title">
            <div className="modal-header">
              <div>
                <span className="eyebrow">{modal.mode === 'create' ? 'NOVO ACESSO EM SENHA' : 'GERENCIAR ACESSO EXISTENTE'}</span>
                <h2 id="access-modal-title">{modal.nome}</h2>
                <p>{modal.mode === 'create' ? 'Cria login compatível com todos os módulos e controla acesso via Op106.' : `Mantém o perfil original${modal.perfil ? ` (Perfil ${modal.perfil})` : ''} e as permissões dos demais módulos.`}</p>
              </div>
              <button type="button" className="icon-button" onClick={() => setModal(null)} aria-label="Fechar"><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveModal} className="access-modal-form">
              {modal.mode === 'create' ? (
                <div className="incident-form-grid">
                  <label className="input-field">
                    <span>Usuário de login (máx. 20 caracteres) *</span>
                    <input id="access-new-user" value={formUsuario} maxLength={20} onChange={e => setFormUsuario(e.target.value.toUpperCase())} required placeholder="EX: MARIA SILVA" />
                  </label>
                  <label className="input-field">
                    <span>E-mail (opcional, máx. 40 caracteres)</span>
                    <input id="access-new-email" type="email" value={formEmail} maxLength={40} onChange={e => setFormEmail(e.target.value)} placeholder="enfermeira@cuidaeamor.com.br" />
                  </label>
                </div>
              ) : (
                <div className="access-existing-box">
                  <div><small>USUÁRIO</small><strong>{modal.usuario}</strong></div>
                  <div><small>PERFIL ORIGINAL</small><strong>{modal.perfil ? `Perfil ${modal.perfil} (preservado)` : 'Sem perfil'}</strong></div>
                  <div><small>E-MAIL</small><strong>{modal.email || 'Não informado'}</strong></div>
                </div>
              )}

              <div className="incident-form-grid">
                <label className="input-field">
                  <span>Nome completo (assinatura no prontuário)</span>
                  <input value={formNomeCompleto} maxLength={120} onChange={e => setFormNomeCompleto(e.target.value)} placeholder="Ex.: Mariana Valverde Souza" />
                </label>
                <label className="input-field">
                  <span>COREN / UF</span>
                  <input value={formCoren} maxLength={40} onChange={e => setFormCoren(e.target.value.toUpperCase())} placeholder="Ex.: COREN-BA 123456-ENF" />
                </label>
                <label className="input-field">
                  <span>Categoria profissional</span>
                  <select value={formCategoria} onChange={e => setFormCategoria(e.target.value)}>
                    <option value="Enfermeira(o)">Enfermeira(o)</option>
                    <option value="Técnica(o) de Enfermagem">Técnica(o) de Enfermagem</option>
                    <option value="Coordenação Clínica">Coordenação Clínica</option>
                    <option value="Administração">Administração</option>
                  </select>
                </label>
              </div>

              <div className="access-toggle-row access-toggle-switch-row">
                <div>
                  <strong>Acesso às visitas clínicas (Op106 = X)</strong>
                  <small>Define se esta profissional está ativa ou inativa para acessar e receber visitas em todos os módulos.</small>
                </div>
                <StatusSwitch
                  checked={formHabilitada}
                  label="Acesso às visitas clínicas"
                  onChange={setFormHabilitada}
                />
              </div>

              {podeGerenciarExclusao && (
                <div className="access-toggle-row access-toggle-switch-row">
                  <div>
                    <strong>Permitir excluir registros clínicos</strong>
                    <small>{modal.mode === 'existing' && modal.isOtavio ? 'Otávio possui permissão permanente para excluir registros.' : 'Autoriza excluir visitas, evoluções clínicas e intercorrências (liberado apenas por Otávio).'}</small>
                  </div>
                  <StatusSwitch
                    checked={modal.mode === 'existing' && modal.isOtavio ? true : formPodeExcluir}
                    disabled={modal.mode === 'existing' && modal.isOtavio}
                    tone="danger"
                    label="Permitir excluir registros clínicos"
                    onChange={setFormPodeExcluir}
                  />
                </div>
              )}

              {modal.mode === 'existing' && (
                <div className="access-toggle-row access-toggle-switch-row">
                  <div>
                    <strong>Redefinir senha de acesso (4 dígitos)</strong>
                    <small>Inativo: mantém exatamente a mesma senha já utilizada nos outros módulos.</small>
                  </div>
                  <StatusSwitch
                    checked={changePassword}
                    tone="brand"
                    label="Redefinir senha de acesso"
                    onChange={next => { setChangePassword(next); if (!next) setFormSenha('') }}
                  />
                </div>
              )}

              {(modal.mode === 'create' || changePassword) && (
                <label className="input-field">
                  <span>Senha numérica de 4 dígitos *</span>
                  <input
                    id="access-pin-input"
                    type="password"
                    inputMode="numeric"
                    pattern="\d{4}"
                    maxLength={4}
                    value={formSenha}
                    onChange={e => setFormSenha(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="Ex.: 1234"
                    required
                  />
                </label>
              )}

              <div className="modal-footer">
                <button type="button" className="secondary" onClick={() => setModal(null)}>Cancelar</button>
                <button type="submit" className="primary" disabled={saving}>
                  <Check size={16} />{saving ? 'Salvando…' : modal.mode === 'create' ? 'Criar e salvar acesso' : 'Salvar alterações'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  )
}
