'use client'

import { useEffect, useMemo, useState } from 'react'
import { Activity, AlertTriangle, Ban, BarChart3, CalendarDays, ChevronLeft, ChevronRight, Clock3, Download, HeartHandshake, MapPin, MessageSquare, Printer, RefreshCw, Search, ShieldCheck, SlidersHorizontal, Star, UsersRound } from 'lucide-react'
import AuditWorkspace from './audit-workspace'
import { getEffectiveVisitStatus, getVisitStatusLabel } from '@/lib/visitScheduleRules'

type ReportVisit = {
  VisitaId: number; CodCli: number; EvolucaoId?: number | null; NomePaciente?: string; Idade?: number | null; Regiao?: string | null
  EnfermeiraCodUsu?: number; Enfermeira?: string; DataHora: string; DuracaoMinutos?: number | null; Status: string; StatusEfetivo?: string; StatusLabel?: string; MotivoStatus?: string | null; Satisfacao?: string | null; EscalaId?: string | null
  SatisfacaoMonitoramentoComunicacao?: number | null; SatisfacaoSuporteEnfermagem?: number | null
  SatisfacaoCuidadoresDia?: number | null; SatisfacaoCuidadoresNoite?: number | null
  SatisfacaoMonitoramentoSemana?: number | null; SatisfacaoMonitoramentoFimSemana?: number | null
  SatisfacaoEquipeManha?: number | null; SatisfacaoEquipeTarde?: number | null
}
type ReportData = {
  visitas: ReportVisit[]
  enfermeiras: { id: number; nome: string }[]
  aderencia?: { mes: string; enfermeiraId: number; enfermeira: string; escalaId: string; previstas: number; realizadas: number; naoRealizadas?: number; emAberto?: number; percentual: number }[]
  alertasSatisfacao?: { VisitaId: number; CodCli: number; NomePaciente?: string; Enfermeira?: string; DataHora: string; menorNota: number }[]
  produtividade?: {
    porEnfermeira: Array<{
      enfermeiraId: number; enfermeira: string; total: number; realizadas: number; naoRealizadas: number; canceladas: number
      taxaRealizacao: number | null; duracaoMediaMinutos: number | null; visitasCurtas: number; visitasLongas: number
      convitesWa: number; confirmadasWa: number; recusadasOuAlteracaoWa: number; bairrosAtendidos: number
    }>
    porBairro: Array<{ bairro: string; total: number; realizadas: number; naoRealizadas: number; taxaRealizacao: number; duracaoMediaMinutos: number | null }>
    whatsapp: { convitesEnviados: number; confirmadas: number; recusadas: number; solicitacoesAlteracao: number; taxaConfirmacao: number | null }
    escalasAltoRisco: Array<{ codCli: number; nomePaciente: string; tipo: string; pontuacao: number; classificacao: string; nivelRisco: string; dataHora: string; enfermeira: string }>
  }
  resumo: {
    total: number; realizadas: number; pendentes: number; foraDoHorario?: number; naoRealizadas?: number; naoRealizadasTotal?: number; canceladas?: number; duracaoMediaMinutos?: number | null; taxaRealizacao?: number | null
    comSatisfacao: number; taxaRespostaSatisfacao?: number | null
    tendenciaMensal?: { mes: string; visitas: number; respostas: number; media: number | null }[]
    mediaGeralSatisfacao?: number | null; mediasSatisfacao: Record<string, number | null>; quantidadeAvaliacoes?: Record<string, number>
  }
}

const blank: ReportData = { visitas: [], enfermeiras: [], aderencia: [], alertasSatisfacao: [], resumo: { total: 0, realizadas: 0, pendentes: 0, foraDoHorario: 0, naoRealizadas: 0, naoRealizadasTotal: 0, canceladas: 0, taxaRealizacao: null, comSatisfacao: 0, mediasSatisfacao: {} } }
const ratings = [
  ['SatisfacaoMonitoramentoComunicacao', 'Monitoramento & Comunicação'],
  ['SatisfacaoSuporteEnfermagem', 'Suporte da Enfermagem'],
  ['SatisfacaoCuidadoresDia', 'Cuidadores · dia'],
  ['SatisfacaoCuidadoresNoite', 'Cuidadores · noite'],
] as const
const legacyRatings = [
  ['SatisfacaoMonitoramentoSemana', 'Monitoramento · dia de semana'],
  ['SatisfacaoMonitoramentoFimSemana', 'Monitoramento · fim de semana'],
  ['SatisfacaoEquipeManha', 'Equipe · manhã'],
  ['SatisfacaoEquipeTarde', 'Equipe · tarde'],
] as const
const ratingSummaryKeys = {
  SatisfacaoMonitoramentoComunicacao: 'monitoramentoComunicacao',
  SatisfacaoSuporteEnfermagem: 'suporteEnfermagem',
  SatisfacaoCuidadoresDia: 'cuidadoresDia',
  SatisfacaoCuidadoresNoite: 'cuidadoresNoite',
} as const
const statusNames: Record<string, string> = { PENDENTE: 'Pendente', CONFIRMADA: 'Confirmada', EM_ATENDIMENTO: 'Em atendimento', REALIZADA: 'Realizada', NAO_REALIZADA: 'Não realizada', CANCELADA: 'Cancelada' }

export default function ReportsWorkspace({ onOpenMedicalRecord }: { onOpenMedicalRecord?: (codCli: number, evolucaoId?: number | null) => void } = {}) {
  const [data, setData] = useState<ReportData>(blank)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [section, setSection] = useState<'atendimentos' | 'aderencia' | 'produtividade' | 'satisfacao' | 'auditoria'>('atendimentos')
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false)
  const [period, setPeriod] = useState<'mensal' | 'trimestral' | 'anual'>('mensal')
  const [year, setYear] = useState(new Date().getFullYear())
  const [month, setMonth] = useState(new Date().getMonth() + 1)
  const [quarter, setQuarter] = useState(Math.floor(new Date().getMonth() / 3) + 1)
  const [filters, setFilters] = useState({ dataInicio: '', dataFim: '', enfermeira: '', buscaIdoso: '', bairro: '', idadeMin: '', idadeMax: '', regiao: '', status: '' })
  const [visitsPage, setVisitsPage] = useState(1)
  const VISITS_PAGE_SIZE = 30
  const periodRange = useMemo(() => {
    const startMonth = period === 'anual' ? 0 : period === 'trimestral' ? (quarter - 1) * 3 : month - 1
    const monthCount = period === 'anual' ? 12 : period === 'trimestral' ? 3 : 1
    const start = new Date(year, startMonth, 1)
    const end = new Date(year, startMonth + monthCount, 0)
    const toDateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    return { start: toDateKey(start), end: toDateKey(end) }
  }, [period, year, month, quarter])
  const query = useMemo(() => {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (section === 'satisfacao' && (key === 'dataInicio' || key === 'dataFim')) return
      if (value.trim()) params.set(key, value.trim())
    })
    if (section === 'satisfacao') {
      params.set('dataInicio', periodRange.start)
      params.set('dataFim', periodRange.end)
    }
    return params.toString()
  }, [filters, section, periodRange])

  useEffect(() => {
    if (section === 'auditoria') return
    let live = true
    const controller = new AbortController()
    const load = async () => {
      if (document.hidden) return
      try {
        const response = await fetch(`/api/atendimento-clinico/relatorios${query ? `?${query}` : ''}`, { cache: 'no-store', signal: controller.signal })
        const result = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(result.mensagem || 'Não foi possível carregar o relatório.')
        if (!live) return
        setData(result)
        setVisitsPage(1)
        setUpdatedAt(new Date())
        setError('')
      } catch (caught) {
        if (live && !(caught instanceof DOMException && caught.name === 'AbortError')) setError(caught instanceof Error ? caught.message : 'Não foi possível carregar o relatório.')
      } finally {
        if (live) setLoading(false)
      }
    }
    setLoading(true)
    const timer = window.setTimeout(() => { void load() }, 250)
    const interval = window.setInterval(load, 30_000)
    return () => { live = false; window.clearTimeout(timer); window.clearInterval(interval); controller.abort() }
  }, [query, refreshKey, section])

  const resetFilters = () => setFilters({ dataInicio: '', dataFim: '', enfermeira: '', buscaIdoso: '', bairro: '', idadeMin: '', idadeMax: '', regiao: '', status: '' })
  const extraFiltersCount = [filters.bairro, filters.status, filters.regiao, filters.idadeMin, filters.idadeMax].filter(Boolean).length
  const averages = data.resumo.mediasSatisfacao || {}
  const feedbacks = data.visitas.filter(visit => [...ratings, ...legacyRatings].some(([field]) => Number(visit[field]) > 0) || String(visit.Satisfacao || '').trim())
  const periodLabel = period === 'anual' ? String(year) : period === 'trimestral' ? `${quarter}º trimestre de ${year}` : `${new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(new Date(year, month - 1, 1))} de ${year}`
  const exportVisitsCsv = () => {
    const headers = ['Data', 'Horário', 'Idoso', 'Código', 'Idade', 'Região', 'Escala', 'Enfermeira', 'Status', 'Duração (min)', 'Motivo', 'Comentário']
    const lines = data.visitas.map(visit => [
      new Date(visit.DataHora).toLocaleDateString('pt-BR'),
      new Date(visit.DataHora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      visit.NomePaciente || `Idoso #${visit.CodCli}`,
      visit.CodCli,
      visit.Idade ?? '',
      visit.Regiao || '',
      visit.EscalaId || '',
      visit.Enfermeira || '',
      visit.StatusLabel || getVisitStatusLabel(visit.Status, visit.DataHora),
      visit.DuracaoMinutos ?? '',
      visit.MotivoStatus || '',
      visit.Satisfacao || '',
    ])
    const csv = [headers, ...lines].map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `relatorio-atendimentos-${filters.dataInicio || 'geral'}.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const exportAdherenceCsv = () => {
    const rows = data.aderencia || []
    const headers = ['Mês', 'Enfermeira', 'Escala', 'Previstas', 'Realizadas', 'Não realizadas / Atraso', 'Aderência (%)']
    const lines = rows.map(item => [item.mes, item.enfermeira, item.escalaId, item.previstas, item.realizadas, item.naoRealizadas || 0, `${item.percentual}%`])
    const csv = [headers, ...lines].map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `aderencia-visitas-${filters.dataInicio || 'geral'}.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const exportProductivityCsv = () => {
    const rows = data.produtividade?.porEnfermeira || []
    const headers = ['Enfermeira', 'Total visitas', 'Realizadas', 'Não realizadas/Atraso', 'Canceladas', 'Taxa realização (%)', 'Duração média (min)', 'Bairros atendidos', 'Convites WhatsApp', 'Confirmadas WhatsApp']
    const lines = rows.map(item => [
      item.enfermeira, item.total, item.realizadas, item.naoRealizadas, item.canceladas,
      item.taxaRealizacao === null ? '' : `${item.taxaRealizacao}%`, item.duracaoMediaMinutos ?? '',
      item.bairrosAtendidos, item.convitesWa, item.confirmadasWa,
    ])
    const csv = [headers, ...lines].map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `produtividade-sla-${filters.dataInicio || 'geral'}.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const totalVisitPages = Math.max(1, Math.ceil(data.visitas.length / VISITS_PAGE_SIZE))
  const pagedVisits = data.visitas.slice((visitsPage - 1) * VISITS_PAGE_SIZE, visitsPage * VISITS_PAGE_SIZE)
  const exportSatisfaction = () => {
    const headers = ['Data', 'Horário', 'Idoso', 'Idade', 'Região', 'Escala', 'Enfermeira', 'Status da visita', ...ratings.map(([, label]) => label), ...legacyRatings.map(([, label]) => `Anterior · ${label}`), 'Comentário do contratante']
    const lines = feedbacks.map(visit => [
      new Date(visit.DataHora).toLocaleDateString('pt-BR'), new Date(visit.DataHora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), visit.NomePaciente || `Idoso #${visit.CodCli}`, visit.Idade ?? '', visit.Regiao || '', visit.EscalaId || '', visit.Enfermeira || '', statusNames[visit.Status] || visit.Status,
      visit.SatisfacaoMonitoramentoComunicacao ?? '', visit.SatisfacaoSuporteEnfermagem ?? '', visit.SatisfacaoCuidadoresDia ?? '', visit.SatisfacaoCuidadoresNoite ?? '', visit.SatisfacaoMonitoramentoSemana ?? '', visit.SatisfacaoMonitoramentoFimSemana ?? '', visit.SatisfacaoEquipeManha ?? '', visit.SatisfacaoEquipeTarde ?? '', visit.Satisfacao || '',
    ])
    const csv = [headers, ...lines].map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `satisfacao-contratante-${period}-${periodRange.start}-${periodRange.end}.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <div className="report-workspace">
    <div className="page-heading">
      <div><span className="eyebrow">GESTÃO DO CUIDADO</span><h1>Relatórios clínicos</h1><p>Filtre, acompanhe indicadores e exporte relatórios de atendimentos e satisfação.</p></div>
      <div className="report-header-actions">
        {section === 'atendimentos' && <>
          <button className="secondary" onClick={exportVisitsCsv} disabled={!data.visitas.length}><Download size={15} />Exportar CSV</button>
          <button className="secondary" onClick={() => window.print()} disabled={!data.visitas.length}><Printer size={15} />Imprimir / PDF</button>
        </>}
        {section !== 'auditoria' && <button className="secondary" onClick={() => setRefreshKey(value => value + 1)} disabled={loading}><RefreshCw size={15} className={loading ? 'spin-icon' : ''} />Atualizar</button>}
      </div>
    </div>

    {error && <div className="report-error" role="alert">{error}</div>}

    <nav className="report-subnav" aria-label="Tipo de relatório">
      <button className={section === 'atendimentos' ? 'active' : ''} onClick={() => setSection('atendimentos')}><CalendarDays size={16} /><span className="subnav-full">Atendimentos</span><span className="subnav-short">Atendimentos</span></button>
      <button className={section === 'aderencia' ? 'active' : ''} onClick={() => setSection('aderencia')}><Activity size={16} /><span className="subnav-full">Aderência</span><span className="subnav-short">Aderência</span></button>
      <button className={section === 'produtividade' ? 'active' : ''} onClick={() => setSection('produtividade')}><BarChart3 size={16} /><span className="subnav-full">Produtividade & SLA</span><span className="subnav-short">SLA</span></button>
      <button className={section === 'satisfacao' ? 'active' : ''} onClick={() => setSection('satisfacao')}><Star size={16} /><span className="subnav-full">Satisfação</span><span className="subnav-short">Satisfação</span></button>
      <button className={section === 'auditoria' ? 'active' : ''} onClick={() => setSection('auditoria')}><ShieldCheck size={16} /><span className="subnav-full">Auditoria</span><span className="subnav-short">Auditoria</span></button>
    </nav>

    {(section === 'atendimentos' || section === 'aderencia' || section === 'produtividade') && <>
      <section className="panel report-filters report-filters-compact">
        <div className="report-filter-grid">
          <label className="input-field"><span>Data inicial</span><input type="date" value={filters.dataInicio} onChange={e => setFilters({ ...filters, dataInicio: e.target.value })} /></label>
          <label className="input-field"><span>Data final</span><input type="date" value={filters.dataFim} onChange={e => setFilters({ ...filters, dataFim: e.target.value })} /></label>
          <label className="input-field"><span>Enfermeira</span><div className="select-wrap"><select value={filters.enfermeira} onChange={e => setFilters({ ...filters, enfermeira: e.target.value })}><option value="">Todas as enfermeiras</option>{data.enfermeiras.map(item => <option value={item.id} key={item.id}>{item.nome}</option>)}</select></div></label>
          <label className="input-field"><span>Idoso</span><div className="report-search"><Search size={15} /><input value={filters.buscaIdoso} onChange={e => setFilters({ ...filters, buscaIdoso: e.target.value })} placeholder="Nome ou código" /></div></label>
        </div>
        <div className="report-filter-toolbar">
          <button type="button" className="text-action" onClick={() => setMoreFiltersOpen(value => !value)}><SlidersHorizontal size={14} />{moreFiltersOpen ? 'Ocultar filtros avançados' : `Mais filtros${extraFiltersCount ? ` (${extraFiltersCount})` : ''}`}</button>
          {(filters.dataInicio || filters.dataFim || filters.enfermeira || filters.buscaIdoso || extraFiltersCount > 0) && <button type="button" className="text-action" onClick={resetFilters}>Limpar tudo</button>}
        </div>
        {moreFiltersOpen && <div className="report-filter-grid report-filter-extra">
          <label className="input-field"><span>Bairro</span><div className="report-search"><Search size={15} /><input value={filters.bairro} onChange={e => setFilters({ ...filters, bairro: e.target.value })} placeholder="Ex.: Pituba, Barra" /></div></label>
          <label className="input-field"><span>Status</span><div className="select-wrap"><select value={filters.status} onChange={e => setFilters({ ...filters, status: e.target.value })}><option value="">Todos os status</option><option value="NAO_REALIZADA_OU_VENCIDA">Não realizadas / Fora do horário</option><option value="VENCIDA">Fora do horário (vencidas)</option><option value="NAO_REALIZADA">Não realizada</option><option value="PENDENTE">Pendente (no prazo)</option><option value="CONFIRMADA">Confirmada (no prazo)</option><option value="EM_ATENDIMENTO">Em atendimento (no prazo)</option><option value="REALIZADA">Realizada</option><option value="CANCELADA">Cancelada</option></select></div></label>
          <label className="input-field"><span>Região</span><div className="select-wrap"><select value={filters.regiao} onChange={e => setFilters({ ...filters, regiao: e.target.value })}><option value="">Todas as regiões</option><option value="SALVADOR">Salvador</option><option value="LAURO DE FREITAS">Lauro de Freitas</option></select></div></label>
          <label className="input-field"><span>Idade mínima</span><input type="number" min="0" max="125" value={filters.idadeMin} onChange={e => setFilters({ ...filters, idadeMin: e.target.value })} placeholder="Qualquer" /></label>
          <label className="input-field"><span>Idade máxima</span><input type="number" min="0" max="125" value={filters.idadeMax} onChange={e => setFilters({ ...filters, idadeMax: e.target.value })} placeholder="Qualquer" /></label>
        </div>}
      </section>

      <div className="report-stats cols-5">
        <article className="report-stat"><span className="report-stat-icon lavender"><CalendarDays size={18} /></span><div><small>ATENDIMENTOS</small><strong>{data.resumo.total}</strong></div></article>
        <article className="report-stat"><span className="report-stat-icon mint"><HeartHandshake size={18} /></span><div><small>REALIZADOS</small><strong>{data.resumo.realizadas}{data.resumo.taxaRealizacao !== null && data.resumo.taxaRealizacao !== undefined && <small className="score-scale"> ({data.resumo.taxaRealizacao}%)</small>}</strong>{data.resumo.duracaoMediaMinutos ? <span className="report-stat-sub">Duração média: {data.resumo.duracaoMediaMinutos} min</span> : null}</div></article>
        <article className="report-stat"><span className="report-stat-icon peach"><Clock3 size={18} /></span><div><small>NO PRAZO</small><strong>{data.resumo.pendentes}</strong></div></article>
        <article className={`report-stat ${(data.resumo.naoRealizadasTotal || 0) > 0 ? 'is-alert' : ''}`}><span className="report-stat-icon danger"><AlertTriangle size={18} /></span><div><small>NÃO REALIZ. / ATRASO</small><strong>{data.resumo.naoRealizadasTotal || 0}</strong>{(data.resumo.naoRealizadasTotal || 0) > 0 && <span className="report-stat-sub">{data.resumo.naoRealizadas || 0} não real. · {data.resumo.foraDoHorario || 0} venc.</span>}</div></article>
        <article className="report-stat"><span className="report-stat-icon rose"><Ban size={18} /></span><div><small>CANCELADOS</small><strong>{data.resumo.canceladas || 0}</strong></div></article>
      </div>
    </>}

    {section === 'aderencia' && <section className="panel report-table-panel adherence-panel"><div className="report-section-heading"><div><h2>Aderência das visitas por enfermeira e escala</h2><p>Realizadas sobre visitas previstas no recorte aplicado (inclui não realizadas e fora do horário; canceladas ficam fora).</p></div><div className="flex items-center gap-2"><span className="report-count"><Activity size={14} />{data.aderencia?.length || 0} grupos mensais</span><button type="button" className="secondary small" onClick={exportAdherenceCsv} disabled={!(data.aderencia || []).length}><Download size={14} />Exportar CSV</button></div></div><div className="report-table-scroll"><table className="report-table"><thead><tr><th>Mês</th><th>Enfermeira</th><th>Escala</th><th>Previstas</th><th>Realizadas</th><th>Não realiz. / Atraso</th><th>Aderência</th></tr></thead><tbody>{(data.aderencia || []).map((item, index) => <tr key={`${item.mes}-${item.enfermeiraId}-${item.escalaId}-${index}`}><td>{new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(`${item.mes}-01T12:00:00`))}</td><td>{item.enfermeira}</td><td>{item.escalaId === 'Sem escala identificada' ? 'Sem escala identificada' : `#${item.escalaId}`}</td><td>{item.previstas}</td><td>{item.realizadas}</td><td><span className={(item.naoRealizadas || 0) > 0 ? 'adherence-missed' : ''}>{item.naoRealizadas || 0}</span></td><td><strong className="adherence-rate">{item.percentual}%</strong></td></tr>)}{!loading && !(data.aderencia || []).length && <tr><td colSpan={7} className="report-no-results">Não há visitas previstas no recorte selecionado.</td></tr>}</tbody></table></div></section>}

    {section === 'produtividade' && (
      <div className="sla-report-stack">
        <div className="report-stats cols-4">
          <article className="report-stat">
            <span className="report-stat-icon mint"><MessageSquare size={18} /></span>
            <div>
              <small>CONVITES WHATSAPP</small>
              <strong>{data.produtividade?.whatsapp.convitesEnviados ?? 0}</strong>
              <span className="report-stat-sub">Taxa confirmação: {data.produtividade?.whatsapp.taxaConfirmacao != null ? `${data.produtividade.whatsapp.taxaConfirmacao}%` : '—'}</span>
            </div>
          </article>
          <article className="report-stat">
            <span className="report-stat-icon lavender"><HeartHandshake size={18} /></span>
            <div>
              <small>CONFIRMADAS PELO LINK</small>
              <strong>{data.produtividade?.whatsapp.confirmadas ?? 0}</strong>
              <span className="report-stat-sub">{data.produtividade?.whatsapp.recusadas ?? 0} recusas · {data.produtividade?.whatsapp.solicitacoesAlteracao ?? 0} alterações</span>
            </div>
          </article>
          <article className="report-stat">
            <span className="report-stat-icon peach"><Clock3 size={18} /></span>
            <div>
              <small>DURAÇÃO MÉDIA REAL</small>
              <strong>{data.resumo.duracaoMediaMinutos ? `${data.resumo.duracaoMediaMinutos} min` : '—'}</strong>
              <span className="report-stat-sub">Medida entre iniciar e finalizar</span>
            </div>
          </article>
          <article className={`report-stat ${(data.produtividade?.escalasAltoRisco.length || 0) > 0 ? 'is-alert' : ''}`}>
            <span className="report-stat-icon danger"><AlertTriangle size={18} /></span>
            <div>
              <small>ESCALAS EM RISCO</small>
              <strong>{data.produtividade?.escalasAltoRisco.length ?? 0}</strong>
              <span className="report-stat-sub">Braden / Morse / Katz / EVA</span>
            </div>
          </article>
        </div>

        <section className="panel report-table-panel">
          <div className="report-section-heading">
            <div>
              <h2>Produtividade e SLA por enfermeira</h2>
              <p>Volume, taxa de realização, tempo médio em campo, cobertura de bairros e retorno via WhatsApp.</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="report-count"><UsersRound size={14} />{data.produtividade?.porEnfermeira.length || 0} profissionais</span>
              <button type="button" className="secondary small" onClick={exportProductivityCsv} disabled={!(data.produtividade?.porEnfermeira || []).length}><Download size={14} />Exportar CSV</button>
            </div>
          </div>
          <div className="report-table-scroll">
            <table className="report-table">
              <thead><tr><th>Enfermeira</th><th>Visitas</th><th>Realizadas</th><th>Atraso / Não real.</th><th>Duração média</th><th>Bairros</th><th>WhatsApp (Conf./Env.)</th></tr></thead>
              <tbody>
                {(data.produtividade?.porEnfermeira || []).map(item => (
                  <tr key={item.enfermeiraId}>
                    <td><strong>{item.enfermeira}</strong></td>
                    <td>{item.total}</td>
                    <td><strong>{item.realizadas}</strong>{item.taxaRealizacao !== null ? <small> ({item.taxaRealizacao}%)</small> : null}</td>
                    <td><span className={item.naoRealizadas > 0 ? 'adherence-missed' : ''}>{item.naoRealizadas}</span></td>
                    <td>
                      {item.duracaoMediaMinutos ? `${item.duracaoMediaMinutos} min` : '—'}
                      {(item.visitasCurtas > 0 || item.visitasLongas > 0) && (
                        <small>{item.visitasCurtas > 0 ? `${item.visitasCurtas} <15m` : ''}{item.visitasCurtas > 0 && item.visitasLongas > 0 ? ' · ' : ''}{item.visitasLongas > 0 ? `${item.visitasLongas} >2h` : ''}</small>
                      )}
                    </td>
                    <td>{item.bairrosAtendidos}</td>
                    <td>{item.confirmadasWa} / {item.convitesWa}{item.recusadasOuAlteracaoWa > 0 ? <small> · {item.recusadasOuAlteracaoWa} ret.</small> : null}</td>
                  </tr>
                ))}
                {!loading && !(data.produtividade?.porEnfermeira || []).length && <tr><td colSpan={7} className="report-no-results">Nenhum dado de produtividade no período.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <div className="sla-split-grid">
          <section className="panel report-table-panel">
            <div className="report-section-heading">
              <div><h2><MapPin size={16} /> Cobertura por bairro</h2><p>Top 20 bairros no recorte aplicado.</p></div>
            </div>
            <div className="report-table-scroll">
              <table className="report-table">
                <thead><tr><th>Bairro</th><th>Visitas</th><th>Realizadas</th><th>Taxa</th><th>Tempo médio</th></tr></thead>
                <tbody>
                  {(data.produtividade?.porBairro || []).map(item => (
                    <tr key={item.bairro}>
                      <td><strong>{item.bairro}</strong></td>
                      <td>{item.total}</td>
                      <td>{item.realizadas}</td>
                      <td><strong className="adherence-rate">{item.taxaRealizacao}%</strong></td>
                      <td>{item.duracaoMediaMinutos ? `${item.duracaoMediaMinutos} min` : '—'}</td>
                    </tr>
                  ))}
                  {!loading && !(data.produtividade?.porBairro || []).length && <tr><td colSpan={5} className="report-no-results">Sem visitas distribuídas por bairro.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel report-table-panel">
            <div className="report-section-heading">
              <div><h2><AlertTriangle size={16} /> Pacientes em risco (Escalas Geriátricas)</h2><p>Última pontuação moderada ou alta em Braden, Morse, Katz ou EVA.</p></div>
            </div>
            <div className="report-table-scroll">
              <table className="report-table">
                <thead><tr><th>Paciente</th><th>Escala</th><th>Resultado</th><th>Data</th></tr></thead>
                <tbody>
                  {(data.produtividade?.escalasAltoRisco || []).map((item, idx) => (
                    <tr key={`${item.codCli}-${item.tipo}-${idx}`}>
                      <td>
                        {onOpenMedicalRecord ? (
                          <button type="button" className="report-patient-link" onClick={() => onOpenMedicalRecord(item.codCli, null)}>
                            <strong>{item.nomePaciente}</strong><small>#{item.codCli} · Prontuário</small>
                          </button>
                        ) : <><strong>{item.nomePaciente}</strong><small>#{item.codCli}</small></>}
                      </td>
                      <td><strong>{item.tipo}</strong><small>{item.pontuacao} pts</small></td>
                      <td><span className={`report-status ${item.nivelRisco.toUpperCase() === 'ALTO' ? 'cancelada' : 'nao_realizada'}`}>{item.classificacao}</span></td>
                      <td>{new Date(item.dataHora).toLocaleDateString('pt-BR')}</td>
                    </tr>
                  ))}
                  {!loading && !(data.produtividade?.escalasAltoRisco || []).length && <tr><td colSpan={4} className="report-no-results">Nenhuma escala geriátrica em risco moderado/alto registrada.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    )}

    {section === 'atendimentos' && <section className="panel report-table-panel"><div className="report-section-heading"><div><h2>Visitas encontradas</h2><p>{data.visitas.length} registros com os filtros selecionados.</p></div><span className="report-count"><UsersRound size={15} />{data.visitas.length}</span></div>
      <div className="report-table-scroll"><table className="report-table"><thead><tr><th>Data</th><th>Idoso</th><th>Idade</th><th>Região</th><th>Escala</th><th>Enfermeira</th><th>Status / Duração</th><th>Satisfação</th></tr></thead><tbody>
        {pagedVisits.map(visit => {
          const scores = ratings.map(([field]) => visit[field]).filter((score): score is number => typeof score === 'number' && Number.isFinite(score) && score >= 1 && score <= 5)
          const previousScores = legacyRatings.map(([field]) => visit[field]).filter((score): score is number => typeof score === 'number' && Number.isFinite(score) && score >= 1 && score <= 5)
          const usingLegacy = scores.length === 0 && previousScores.length > 0
          const shownScores = usingLegacy ? previousScores : scores
          const avg = shownScores.length ? (shownScores.reduce((sum, value) => sum + Number(value), 0) / shownScores.length).toFixed(1) : null
          const effectiveStatus = (visit.StatusEfetivo || getEffectiveVisitStatus(visit.Status, visit.DataHora)).toLowerCase()
          const effectiveLabel = visit.StatusLabel || getVisitStatusLabel(visit.Status, visit.DataHora)
          return <tr key={visit.VisitaId}><td><strong>{new Date(visit.DataHora).toLocaleDateString('pt-BR')}</strong><small>{new Date(visit.DataHora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small></td><td>{onOpenMedicalRecord ? <button type="button" className="report-patient-link" onClick={() => onOpenMedicalRecord(visit.CodCli, visit.EvolucaoId ?? null)} title="Abrir prontuário clínico"><strong>{visit.NomePaciente || `Idoso #${visit.CodCli}`}</strong><small>#{visit.CodCli} · Ver prontuário</small></button> : <><strong>{visit.NomePaciente || `Idoso #${visit.CodCli}`}</strong><small>#{visit.CodCli}</small></>}</td><td>{visit.Idade ?? '—'}</td><td>{visit.Regiao || '—'}</td><td>{visit.EscalaId ? `#${visit.EscalaId}` : '—'}</td><td>{visit.Enfermeira || `Profissional #${visit.EnfermeiraCodUsu || ''}`}</td><td><span className={`report-status ${effectiveStatus}`}>{effectiveLabel}</span>{visit.DuracaoMinutos ? <small className="report-duration-chip"><Clock3 size={11} /> {visit.DuracaoMinutos} min</small> : null}{visit.MotivoStatus && <small className="report-status-motivo" title={visit.MotivoStatus}>{visit.MotivoStatus}</small>}</td><td><div className="report-rating">{avg ? <><Star size={14} fill="currentColor" />{avg} / 5</> : 'Pendente'}</div>{usingLegacy && <small>Formulário anterior</small>}{visit.Satisfacao && <small className="satisfaction-comment" title={visit.Satisfacao}>{visit.Satisfacao}</small>}</td></tr>
        })}
        {!loading && data.visitas.length === 0 && <tr><td colSpan={8} className="report-no-results">Nenhum atendimento encontrado para esses filtros.</td></tr>}
      </tbody></table></div>
      {totalVisitPages > 1 && (
        <div className="table-pagination">
          <span>Página {visitsPage} de {totalVisitPages} · {data.visitas.length} visitas</span>
          <div>
            <button type="button" className="secondary small" disabled={visitsPage <= 1} onClick={() => setVisitsPage(p => Math.max(1, p - 1))}><ChevronLeft size={14} />Anterior</button>
            <button type="button" className="secondary small" disabled={visitsPage >= totalVisitPages} onClick={() => setVisitsPage(p => Math.min(totalVisitPages, p + 1))}>Próxima<ChevronRight size={14} /></button>
          </div>
        </div>
      )}
    </section>}

    {section === 'satisfacao' && <>
      <section className="panel report-satisfaction">
        <div className="report-section-heading">
          <div>
            <span className="eyebrow">FECHAMENTO DE SATISFAÇÃO</span>
            <h2>Satisfação do contratante</h2>
            <p>Período: {periodLabel}{updatedAt ? ` · Atualizado às ${updatedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="secondary" onClick={exportSatisfaction} disabled={!feedbacks.length}><Download size={15} />Exportar CSV</button>
            <button className="secondary" onClick={() => window.print()}><Printer size={15} />Imprimir / PDF</button>
          </div>
        </div>
        <div className="report-print-heading"><img src="/logo01.svg" alt="Cuida e Amor" /><div><h1>Relatório de satisfação · Cuida e Amor</h1><p>{periodLabel} · Gerado em {new Date().toLocaleDateString('pt-BR')}</p></div></div>
        <div className="satisfaction-period">
          <div className="period-options" role="group" aria-label="Período do relatório">{(['mensal', 'trimestral', 'anual'] as const).map(value => <button className={period === value ? 'active' : ''} key={value} onClick={() => setPeriod(value)}>{value.charAt(0).toUpperCase() + value.slice(1)}</button>)}</div>
          <label className="period-select"><span>Ano</span><input type="number" min="2000" max="2100" value={year} onChange={event => setYear(Number(event.target.value))} /></label>
          {period === 'mensal' && <label className="period-select"><span>Mês</span><select value={month} onChange={event => setMonth(Number(event.target.value))}>{Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(new Date(2026, index, 1))}</option>)}</select></label>}
          {period === 'trimestral' && <label className="period-select"><span>Trimestre</span><select value={quarter} onChange={event => setQuarter(Number(event.target.value))}><option value={1}>1º trimestre · jan–mar</option><option value={2}>2º trimestre · abr–jun</option><option value={3}>3º trimestre · jul–set</option><option value={4}>4º trimestre · out–dez</option></select></label>}
          <button type="button" className="text-action" onClick={() => setMoreFiltersOpen(value => !value)}><SlidersHorizontal size={14} />{moreFiltersOpen ? 'Ocultar filtros' : `Refinar filtros${(extraFiltersCount + (filters.enfermeira ? 1 : 0) + (filters.buscaIdoso ? 1 : 0)) ? ` (${extraFiltersCount + (filters.enfermeira ? 1 : 0) + (filters.buscaIdoso ? 1 : 0)})` : ''}`}</button>
        </div>
        {moreFiltersOpen && <div className="report-filter-grid report-filter-extra" style={{ marginBottom: 16 }}>
          <label className="input-field"><span>Enfermeira</span><div className="select-wrap"><select value={filters.enfermeira} onChange={e => setFilters({ ...filters, enfermeira: e.target.value })}><option value="">Todas as enfermeiras</option>{data.enfermeiras.map(item => <option value={item.id} key={item.id}>{item.nome}</option>)}</select></div></label>
          <label className="input-field"><span>Idoso</span><div className="report-search"><Search size={15} /><input value={filters.buscaIdoso} onChange={e => setFilters({ ...filters, buscaIdoso: e.target.value })} placeholder="Nome ou código" /></div></label>
          <label className="input-field"><span>Bairro</span><div className="report-search"><Search size={15} /><input value={filters.bairro} onChange={e => setFilters({ ...filters, bairro: e.target.value })} placeholder="Ex.: Pituba, Barra" /></div></label>
          <label className="input-field"><span>Região</span><div className="select-wrap"><select value={filters.regiao} onChange={e => setFilters({ ...filters, regiao: e.target.value })}><option value="">Todas as regiões</option><option value="SALVADOR">Salvador</option><option value="LAURO DE FREITAS">Lauro de Freitas</option></select></div></label>
          <label className="input-field"><span>Idade mínima</span><input type="number" min="0" max="125" value={filters.idadeMin} onChange={e => setFilters({ ...filters, idadeMin: e.target.value })} placeholder="Qualquer" /></label>
          <label className="input-field"><span>Idade máxima</span><input type="number" min="0" max="125" value={filters.idadeMax} onChange={e => setFilters({ ...filters, idadeMax: e.target.value })} placeholder="Qualquer" /></label>
        </div>}
        <div className="report-stats satisfaction-stats">
          <article className="report-stat"><span className="report-stat-icon rose"><Star size={18} /></span><div><small>RESPONDIDOS</small><strong>{data.resumo.comSatisfacao}</strong></div></article>
          <article className="report-stat"><span className="report-stat-icon peach"><Star size={18} /></span><div><small>MÉDIA GERAL</small><strong>{data.resumo.mediaGeralSatisfacao ?? '—'}{data.resumo.mediaGeralSatisfacao !== null && data.resumo.mediaGeralSatisfacao !== undefined && <small className="score-scale"> / 5</small>}</strong></div></article>
          <article className="report-stat"><span className="report-stat-icon lavender"><Activity size={18} /></span><div><small>TAXA DE RESPOSTA</small><strong>{data.resumo.taxaRespostaSatisfacao === null || data.resumo.taxaRespostaSatisfacao === undefined ? '—' : `${data.resumo.taxaRespostaSatisfacao}%`}</strong></div></article>
          <article className="report-stat"><span className="report-stat-icon mint"><CalendarDays size={18} /></span><div><small>VISITAS NO PERÍODO</small><strong>{data.resumo.total}</strong></div></article>
        </div>
        {(data.alertasSatisfacao || []).length > 0 && <section className="low-rating-panel" aria-label="Avaliações que precisam de acompanhamento"><div><strong>Retorno preventivo</strong><span>Avaliações com nota até 3 em pelo menos uma categoria</span></div><div className="low-rating-list">{data.alertasSatisfacao!.slice(0, 12).map(item => <article key={item.VisitaId}><Star size={14} fill="currentColor" /><strong>{item.NomePaciente || `Idoso #${item.CodCli}`}</strong><span>Nota mais baixa: {item.menorNota}/5 · {item.Enfermeira || 'Equipe clínica'}</span><time>{new Date(item.DataHora).toLocaleDateString('pt-BR')}</time></article>)}</div></section>}
        <div className="rating-summary">{ratings.map(([field, label]) => { const key = ratingSummaryKeys[field]; return <div className="rating-summary-item" key={field}><span>{label}</span><strong>{averages[key] ?? '—'}<small>{averages[key] === null ? '' : ' / 5'}</small></strong><div className="rating-stars" aria-label={averages[key] === null ? 'Sem avaliações' : `${averages[key]} de 5`}>{Array.from({ length: 5 }, (_, starIndex) => <Star key={starIndex} size={13} fill={Number(averages[key] || 0) >= starIndex + 1 ? 'currentColor' : 'none'} />)}</div><small className="rating-response-count">{data.resumo.quantidadeAvaliacoes?.[key] || 0} avaliações</small></div> })}</div>
        <section className="satisfaction-trend"><div><h3>Evolução mensal</h3><p>Média das notas registradas e quantidade de respostas em cada mês.</p></div>{(data.resumo.tendenciaMensal || []).length ? <div className="trend-bars">{data.resumo.tendenciaMensal!.map(item => <div className="trend-month" key={item.mes} aria-label={`${new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(`${item.mes}-01T12:00:00`))}: média ${item.media ?? 'sem notas'} de 5, ${item.respostas} respostas`}><div className="trend-bar-track"><span className="trend-bar" style={{ height: `${Math.max(item.media ? item.media / 5 * 100 : 0, 3)}%` }} /></div><strong>{item.media ?? '—'}</strong><span>{new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(new Date(`${item.mes}-01T12:00:00`))}</span><small>{item.respostas} resp.</small></div>)}</div> : <div className="trend-empty">Ainda não há avaliações neste período.</div>}</section>
      </section>
      <section className="panel report-table-panel"><div className="report-section-heading"><div><h2>Respostas no período</h2><p>{feedbacks.length} avaliações detalhadas · {periodLabel}</p></div><span className="report-count"><Star size={14} />{feedbacks.length}</span></div><div className="report-table-scroll"><table className="report-table satisfaction-table"><thead><tr><th>Data / hora</th><th>Idoso</th><th>Idade / região</th><th>Enfermeira</th><th>Monitoramento & Comunicação</th><th>Suporte da Enfermagem</th><th>Cuidadores · dia</th><th>Cuidadores · noite</th><th>Comentário do contratante</th></tr></thead><tbody>{feedbacks.map(visit => <tr key={visit.VisitaId}><td>{new Date(visit.DataHora).toLocaleDateString('pt-BR')}<small>{new Date(visit.DataHora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · {statusNames[visit.Status] || visit.Status}</small></td><td><strong>{visit.NomePaciente || `Idoso #${visit.CodCli}`}</strong><small>#{visit.CodCli}</small></td><td>{visit.Idade ?? '—'} anos<small>{visit.Regiao || 'Região não informada'}</small></td><td>{visit.Enfermeira || '—'}</td>{ratings.map(([field]) => <td key={field}>{visit[field] ? <span className="report-rating"><Star size={13} fill="currentColor" />{visit[field]} / 5</span> : '—'}</td>)}<td><span className="satisfaction-comment" title={visit.Satisfacao || ''}>{visit.Satisfacao || 'Sem comentário'}</span>{legacyRatings.some(([field]) => Number(visit[field]) >= 1) && <small className="legacy-ratings-summary">Formulário anterior · {legacyRatings.filter(([field]) => Number(visit[field]) >= 1).map(([field, label]) => `${label}: ${visit[field]}/5`).join(' · ')}</small>}</td></tr>)}{!loading && !feedbacks.length && <tr><td colSpan={9} className="report-no-results">Nenhuma resposta de satisfação neste período.</td></tr>}</tbody></table></div></section>
    </>}
    {section === 'auditoria' && <AuditWorkspace />}
  </div>
}