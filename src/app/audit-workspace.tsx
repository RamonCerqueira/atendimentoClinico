'use client'

import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, RefreshCw, Search, ShieldCheck } from 'lucide-react'

type AuditRow = { AuditoriaId: number; CodUsu: number; Profissional: string; Acao: string; Entidade: string; EntidadeId?: string | null; CodCli?: number | null; NomePaciente?: string | null; Detalhes?: string | null; CriadoEm: string }

const PAGE_SIZE = 25
const today = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export default function AuditWorkspace() {
  const [rows, setRows] = useState<AuditRow[]>([])
  const [actions, setActions] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filters, setFilters] = useState({ inicio: '', fim: '', profissional: '', idoso: '', acao: '' })

  useEffect(() => {
    let current = true
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value.trim()))
      setLoading(true)
      fetch(`/api/atendimento-clinico/auditoria${params.size ? `?${params}` : ''}`, { cache: 'no-store', signal: controller.signal })
        .then(async response => { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.mensagem || 'Não foi possível carregar a auditoria.'); return data })
        .then(data => {
          if (!current) return
          setRows(data.registros || [])
          if (Array.isArray(data.acoesDisponiveis)) setActions(data.acoesDisponiveis)
          setPage(1)
          setError('')
        })
        .catch(caught => { if (current && !(caught instanceof DOMException && caught.name === 'AbortError')) setError(caught instanceof Error ? caught.message : 'Não foi possível carregar a auditoria.') })
        .finally(() => { if (current) setLoading(false) })
    }, 250)
    return () => { current = false; window.clearTimeout(timer); controller.abort() }
  }, [filters])

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const pagedRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  function exportCsv() {
    const headers = ['Data e hora', 'Profissional', 'Ação', 'Entidade', 'Idoso', 'Detalhes']
    const values = rows.map(row => [new Date(row.CriadoEm).toLocaleString('pt-BR'), row.Profissional, row.Acao, row.Entidade, row.NomePaciente || (row.CodCli ? `Idoso #${row.CodCli}` : ''), row.Detalhes || ''])
    const csv = [headers, ...values].map(line => line.map(value => `"${String(value).replace(/"/g, '""')}"`).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a'); link.href = url; link.download = `auditoria-clinica-${today()}.csv`; link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <div className="audit-workspace">
    <div className="report-section-heading"><div><h2><ShieldCheck size={18} /> Trilha de auditoria clínica</h2><p>Consultas ao prontuário, logins e alterações realizadas no atendimento.</p></div><div className="audit-actions"><span>{rows.length} registros{rows.length === 500 ? ' · limite de 500' : ''}</span><button className="secondary" onClick={exportCsv} disabled={!rows.length}><Download size={15} />Exportar CSV</button><button className="secondary" onClick={() => setFilters({ ...filters })} disabled={loading}><RefreshCw size={15} />Atualizar</button></div></div>
    {error && <div className="report-error" role="alert">{error}</div>}
    <section className="panel report-filters"><div className="report-filter-grid audit-filters">
      <label className="input-field"><span>De</span><input type="date" value={filters.inicio} onChange={event => setFilters({ ...filters, inicio: event.target.value })} /></label>
      <label className="input-field"><span>Até</span><input type="date" value={filters.fim} onChange={event => setFilters({ ...filters, fim: event.target.value })} /></label>
      <label className="input-field"><span>Profissional (nome ou código)</span><div className="report-search"><Search size={14} /><input value={filters.profissional} onChange={event => setFilters({ ...filters, profissional: event.target.value.slice(0, 80) })} placeholder="Ex.: Mariana ou 59" /></div></label>
      <label className="input-field"><span>Idoso (nome ou código)</span><div className="report-search"><Search size={14} /><input value={filters.idoso} onChange={event => setFilters({ ...filters, idoso: event.target.value.slice(0, 80) })} placeholder="Ex.: Sergio ou 3738" /></div></label>
      <label className="input-field"><span>Ação registrada</span><div className="select-wrap"><select value={filters.acao} onChange={event => setFilters({ ...filters, acao: event.target.value })}><option value="">Todas as ações</option>{actions.map(a => <option key={a} value={a}>{a.split('_').join(' ').toLocaleLowerCase('pt-BR')}</option>)}</select></div></label>
    </div></section>
    <section className="panel report-table-panel"><div className="report-table-scroll"><table className="report-table"><thead><tr><th>Data e hora</th><th>Profissional</th><th>Ação</th><th>Idoso</th><th>Detalhes</th></tr></thead><tbody>{pagedRows.map(row => <tr key={row.AuditoriaId}><td>{new Date(row.CriadoEm).toLocaleString('pt-BR')}</td><td><strong>{row.Profissional}</strong><small>Código #{row.CodUsu}</small></td><td><span className="audit-action-tag">{row.Acao.split('_').join(' ').toLocaleLowerCase('pt-BR')}</span><small>{row.Entidade}{row.EntidadeId ? ` · ${row.EntidadeId}` : ''}</small></td><td>{row.NomePaciente || (row.CodCli ? `Idoso #${row.CodCli}` : '—')}</td><td>{row.Detalhes || '—'}</td></tr>)}{!loading && !rows.length && <tr><td colSpan={5} className="report-no-results">Nenhuma ação encontrada nesse período.</td></tr>}</tbody></table></div>
    {totalPages > 1 && (
      <div className="table-pagination">
        <span>Página {page} de {totalPages} · {rows.length} registros</span>
        <div>
          <button type="button" className="secondary small" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}><ChevronLeft size={14} />Anterior</button>
          <button type="button" className="secondary small" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>Próxima<ChevronRight size={14} /></button>
        </div>
      </div>
    )}
    {loading && <p className="audit-loading">Atualizando trilha de auditoria…</p>}</section>
  </div>
}
