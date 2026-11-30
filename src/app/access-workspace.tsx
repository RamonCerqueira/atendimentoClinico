'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, KeyRound, Lock, RefreshCw, Search, ShieldCheck, UserCheck, UsersRound, X } from 'lucide-react'

type SegmentOption = { id: number; nome: string }
type ProfessionalRow = {
  codCli: number; nome: string; cpf: string | null; email: string | null; telefone: string | null
  bairro: string | null; codSeg: number | null; segmento: string
  codUsu: number | null; usuario: string | null; emailAcesso: string | null; perfil: string | null
  habilitada: boolean; temSenha: boolean
}
type SystemUserRow = {
  codUsu: number; usuario: string; email: string | null; perfil: string | null
  op106: string | null; habilitada: boolean; temSenha: boolean; codCli: number | null
}
type AccessSummary = { habilitadas: number; totalEnfermagem: number; totalUsuariosSenha: number }

type ModalTarget =
  | { mode: 'existing'; codUsu: number; codCli: number | null; nome: string; usuario: string; email: string; perfil: string | null; habilitada: boolean }
  | { mode: 'create'; codCli: number; nome: string; usuario: string; email: string; habilitada: boolean }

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

export default function AccessWorkspace({ onAccessChanged }: { onAccessChanged?: () => void } = {}) {
  const [tab, setTab] = useState<'profissionais' | 'usuarios'>('profissionais')
  const [segmento, setSegmento] = useState('10')
  const [busca, setBusca] = useState('')
  const [userSearch, setUserSearch] = useState('')
  const [segmentos, setSegmentos] = useState<SegmentOption[]>([])
  const [resumo, setResumo] = useState<AccessSummary>({ habilitadas: 0, totalEnfermagem: 0, totalUsuariosSenha: 0 })
  const [profissionais, setProfissionais] = useState<ProfessionalRow[]>([])
  const [usuarios, setUsuarios] = useState<SystemUserRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [modal, setModal] = useState<ModalTarget | null>(null)
  const [formUsuario, setFormUsuario] = useState('')
  const [formEmail, setFormEmail] = useState('')
  const [formHabilitada, setFormHabilitada] = useState(true)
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
        habilitada: !row.habilitada ? true : row.habilitada,
      })
      setFormUsuario(row.usuario || '')
      setFormEmail(row.emailAcesso || row.email || '')
      setFormHabilitada(row.habilitada ? true : true)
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
      })
      setFormUsuario(suggested)
      setFormEmail((row.email || '').slice(0, 40))
      setFormHabilitada(true)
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
    })
    setFormUsuario(u.usuario)
    setFormEmail(u.email || '')
    setFormHabilitada(u.habilitada)
    setChangePassword(false)
    setFormSenha('')
  }

  async function quickToggleUser(u: SystemUserRow) {
    setError(''); setNotice('')
    try {
      const response = await fetch('/api/atendimento-clinico/acessos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codUsu: u.codUsu, codCli: u.codCli, habilitada: !u.habilitada }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.mensagem || 'Não foi possível atualizar o acesso.')
      setNotice(data.mensagem || 'Acesso atualizado.')
      await load(segmento, busca)
      onAccessChanged?.()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível atualizar o acesso.')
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
            senha: changePassword ? formSenha : '',
          }
        : {
            codCli: modal.codCli,
            usuario: formUsuario.trim().slice(0, 20),
            email: formEmail.trim().slice(0, 40),
            habilitada: formHabilitada,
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
          <p>Habilite enfermeiras e profissionais para visitas clínicas com sincronização direta na tabela Senha.</p>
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
                        {row.habilitada ? 'Habilitada · Op106' : row.codUsu ? 'Possui login' : 'Sem login'}
                      </span>
                      <span className="pending-badge tone-brand">{row.segmento}</span>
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
                    <button type="button" className={row.habilitada ? 'secondary small' : 'primary small'} onClick={() => openProfessionalModal(row)}>
                      <KeyRound size={14} />{row.codUsu ? 'Gerenciar acesso' : 'Habilitar acesso'}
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
                      {u.habilitada ? 'Habilitada · Op106 = X' : 'Não habilitada'}
                    </span>
                    {u.perfil && <span className="pending-badge tone-blue">Perfil {u.perfil}</span>}
                  </div>
                  <p className="access-row-sub">
                    CodUsu #{u.codUsu}
                    {u.email ? ` · ${u.email}` : ''}
                    {u.temSenha ? ' · Senha configurada' : ' · Sem senha definida'}
                  </p>
                </div>
                <div className="access-row-actions">
                  <button type="button" className={u.habilitada ? 'secondary small' : 'primary small'} onClick={() => void quickToggleUser(u)}>
                    {u.habilitada ? 'Revogar visitas' : 'Habilitar visitas'}
                  </button>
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
                <p>{modal.mode === 'create' ? 'Cria login compatível com todos os módulos e marca Op106 = X.' : `Mantém o perfil original${modal.perfil ? ` (Perfil ${modal.perfil})` : ''} e as permissões dos demais módulos.`}</p>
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

              <label className="access-toggle-row">
                <input type="checkbox" checked={formHabilitada} onChange={e => setFormHabilitada(e.target.checked)} />
                <span>
                  <strong>Habilitada para visitas clínicas (Op106 = X)</strong>
                  <small>Reflete imediatamente em todos os módulos conectados ao banco único.</small>
                </span>
              </label>

              {modal.mode === 'existing' && (
                <label className="access-toggle-row">
                  <input type="checkbox" checked={changePassword} onChange={e => { setChangePassword(e.target.checked); if (!e.target.checked) setFormSenha('') }} />
                  <span>
                    <strong>Alterar senha de acesso (4 dígitos numéricos)</strong>
                    <small>Desmarcado: mantém exatamente a mesma senha já utilizada nos outros módulos.</small>
                  </span>
                </label>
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
                  <Check size={16} />{saving ? 'Salvando…' : modal.mode === 'create' ? 'Criar e habilitar acesso' : 'Salvar alterações'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  )
}
