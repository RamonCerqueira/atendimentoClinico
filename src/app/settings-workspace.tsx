'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle, BellRing, CalendarClock, Check, CheckCircle2, FileText, Info,
  Lock, RotateCcw, Save, Settings, ShieldAlert, ShieldCheck, Unlock,
} from 'lucide-react'
import {
  ClinicalSettings,
  DEFAULT_CLINICAL_SETTINGS,
  DEFAULT_WHATSAPP_INVITE_TEMPLATE,
  VisitIntervalMode,
} from '@/lib/clinicalSettingsShared'
import { renderWhatsAppInviteText } from '@/lib/whatsappInvite'
import WhatsAppIcon from '@/app/whatsapp-icon'

const INTERVAL_PRESETS = [0, 30, 45, 60, 90, 120]
const WHATSAPP_TOKENS = [
  { token: '{saudacao}', label: 'Saudação' },
  { token: '{paciente}', label: 'Paciente' },
  { token: '{data}', label: 'Data' },
  { token: '{hora}', label: 'Horário' },
  { token: '{enfermeira}', label: 'Enfermeira' },
  { token: '{link}', label: 'Link de confirmação' },
]

function formatWaInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 13)
  const local = digits.startsWith('55') && digits.length > 11 ? digits.slice(2) : digits
  if (local.length > 7) return `${local.slice(0, 2)} ${local.slice(2, 7)}-${local.slice(7)}`
  if (local.length > 2) return `${local.slice(0, 2)} ${local.slice(2)}`
  return local
}

function formatExampleTime(baseMinutes: number, addMinutes: number): string {
  const total = (baseMinutes + addMinutes) % (24 * 60)
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export default function SettingsWorkspace({
  onSaved,
}: {
  onSaved?: (settings: ClinicalSettings) => void
}) {
  const [form, setForm] = useState<ClinicalSettings>(DEFAULT_CLINICAL_SETTINGS)
  const [savedSnapshot, setSavedSnapshot] = useState<ClinicalSettings>(DEFAULT_CLINICAL_SETTINGS)
  const [meta, setMeta] = useState<{ atualizadoEm: string | null; atualizadoPor: string | null }>({
    atualizadoEm: null,
    atualizadoPor: null,
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/atendimento-clinico/configuracoes', { cache: 'no-store' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.sucesso) {
        throw new Error(data.mensagem || 'Não foi possível carregar as configurações.')
      }
      setForm(data.configuracoes)
      setSavedSnapshot(data.configuracoes)
      setMeta(data.meta || { atualizadoEm: null, atualizadoPor: null })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível carregar as configurações.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const hasChanges = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(savedSnapshot),
    [form, savedSnapshot],
  )

  const activeLocksCount = useMemo(() => {
    let count = 0
    if (form.modoIntervaloVisitas === 'BLOQUEIO') count += 1
    if (form.bloquearHorarioPassado) count += 1
    if (form.exigirEscalaAtiva) count += 1
    if (form.exigirMesmoBairroLote) count += 1
    if (form.bloquearAcaoVisitaDataAnterior) count += 1
    if (form.restringirPacientesCarteiraEnfermeira) count += 1
    return count
  }, [form])

  const whatsappPreview = useMemo(() => renderWhatsAppInviteText({
    responsibleName: 'Maria',
    patientName: 'José Carlos da Silva',
    dataHora: new Date('2026-12-15T09:30:00-03:00'),
    nurseName: 'Mariana Valverde',
    confirmUrl: 'https://clinico.cuidaeamor.com.br/confirmar/exemplo123',
    template: form.mensagemConviteWhatsapp,
  }), [form.mensagemConviteWhatsapp])

  async function save(event?: React.FormEvent) {
    if (event) event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/atendimento-clinico/configuracoes', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ configuracoes: form }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.sucesso) {
        throw new Error(data.mensagem || 'Não foi possível salvar as configurações.')
      }
      setForm(data.configuracoes)
      setSavedSnapshot(data.configuracoes)
      setMeta(prev => ({ ...prev, atualizadoEm: data.atualizadoEm || new Date().toISOString() }))
      setNotice(data.mensagem || 'Configurações atualizadas com sucesso.')
      onSaved?.(data.configuracoes)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível salvar as configurações.')
    } finally {
      setSaving(false)
    }
  }

  function restoreDefaults() {
    setForm({ ...DEFAULT_CLINICAL_SETTINGS, whatsappCentral: form.whatsappCentral })
    setNotice('Padrões restaurados no formulário (todas as travas liberadas). Clique em “Salvar alterações” para aplicar.')
    setError('')
  }

  function appendToken(token: string) {
    setForm(current => ({
      ...current,
      mensagemConviteWhatsapp: `${current.mensagemConviteWhatsapp}${current.mensagemConviteWhatsapp.endsWith(' ') || current.mensagemConviteWhatsapp.endsWith('\n') ? '' : ' '}${token}`,
    }))
  }

  const modeOptions: Array<{
    value: VisitIntervalMode
    title: string
    badge: string
    badgeTone: 'open' | 'warn' | 'lock'
    description: string
    example: string
  }> = [
    {
      value: 'LIVRE',
      title: 'Liberado (sem trava)',
      badge: 'Padrão',
      badgeTone: 'open',
      description: 'Não bloqueia nem exibe aviso ao marcar ou remarcar visitas próximas ou até no mesmo horário.',
      example: 'O tempo em minutos abaixo serve apenas como sugestão automática de espaçamento no agendamento em lote.',
    },
    {
      value: 'AVISO',
      title: 'Apenas aviso flexível',
      badge: 'Com confirmação',
      badgeTone: 'warn',
      description: 'Mostra um alerta quando a enfermeira já tiver outra visita dentro do intervalo, mas permite clicar em “Confirmar mesmo assim”.',
      example: 'Ajuda a evitar choques acidentais sem nunca impedir um encaixe urgente ou visita vizinha.',
    },
    {
      value: 'BLOQUEIO',
      title: 'Bloqueio rígido',
      badge: 'Trava ativa',
      badgeTone: 'lock',
      description: 'Impede marcar ou remarcar visitas da mesma enfermeira com menos tempo do que o intervalo configurado.',
      example: 'Opcionalmente, você pode liberar abaixo uma exceção somente para administradores.',
    },
  ]

  const agendaLocks: Array<{
    key: 'bloquearHorarioPassado' | 'exigirEscalaAtiva' | 'exigirMesmoBairroLote' | 'bloquearAcaoVisitaDataAnterior' | 'restringirPacientesCarteiraEnfermeira'
    title: string
    whenOff: string
    whenOn: string
  }> = [
    {
      key: 'bloquearHorarioPassado',
      title: 'Bloquear agendamento ou remarcação em horário passado',
      whenOff: 'Liberado: permite agendar ou remarcar em horários de hoje que já passaram ou em datas anteriores (útil para encaixes imediatos e regularizações).',
      whenOn: 'Bloqueado: exige que toda nova visita ou remarcação seja feita exclusivamente para uma data e horário futuros.',
    },
    {
      key: 'exigirEscalaAtiva',
      title: 'Exigir escala ativa no SoftCare para agendar',
      whenOff: 'Liberado: permite buscar, agendar e remarcar visitas para qualquer idoso ativo no cadastro, mesmo que a escala no SoftCare ainda não esteja lançada nessa data.',
      whenOn: 'Bloqueado: só exibe e permite agendar/remarcar idosos que tenham escala ativa e equipe atribuída no SoftCare na data da visita.',
    },
    {
      key: 'exigirMesmoBairroLote',
      title: 'Restringir agendamento em lote ao mesmo bairro',
      whenOff: 'Liberado: permite selecionar idosos de bairros diferentes no mesmo lote (útil quando a enfermeira atende bairros vizinhos na mesma rota).',
      whenOn: 'Bloqueado: só permite montar um agendamento em lote com idosos que morem exatamente no mesmo bairro.',
    },
    {
      key: 'bloquearAcaoVisitaDataAnterior',
      title: 'Bloquear confirmar ou iniciar visitas de datas anteriores',
      whenOff: 'Liberado: permite confirmar ou iniciar uma visita de dia anterior diretamente na agenda, sem obrigar a remarcar primeiro.',
      whenOn: 'Bloqueado: impede confirmar ou iniciar visitas cuja data já passou, exigindo remarcar, cancelar ou marcar como não realizada antes.',
    },
    {
      key: 'restringirPacientesCarteiraEnfermeira',
      title: 'Restringir busca de pacientes à carteira da enfermeira',
      whenOff: 'Liberado: enfermeiras podem pesquisar e atender qualquer idoso ativo no cadastro (útil para coberturas e substituições).',
      whenOn: 'Bloqueado: enfermeiras visualizam na busca apenas os idosos que possuem visitas vinculadas a elas (administradores sempre veem todos).',
    },
  ]

  return (
    <form className="settings-workspace" onSubmit={save}>
      <div className="view-heading settings-header">
        <div>
          <span className="eyebrow">ADMINISTRAÇÃO DO SISTEMA</span>
          <h1>Configurações</h1>
          <p>Defina se o sistema deve operar livre ou com travas na marcação/remarcação, ajuste o intervalo entre visitas e personalize alertas e WhatsApp.</p>
        </div>
        <div className="settings-header-actions">
          <button type="button" className="secondary" onClick={restoreDefaults} disabled={saving || loading}>
            <RotateCcw size={15} />Restaurar padrões
          </button>
          <button type="submit" className="primary" disabled={saving || loading || !hasChanges}>
            <Save size={15} />{saving ? 'Salvando…' : 'Salvar alterações'}
          </button>
        </div>
      </div>

      {/* Resumo ao vivo */}
      <section className="settings-summary-strip" aria-label="Resumo das regras ativas">
        <div className={`settings-summary-pill ${activeLocksCount === 0 ? 'is-open' : 'is-locked'}`}>
          {activeLocksCount === 0 ? <Unlock size={16} /> : <Lock size={16} />}
          <div>
            <strong>
              {activeLocksCount === 0
                ? 'Agenda 100% liberada (nenhuma trava obrigatória)'
                : `${activeLocksCount} ${activeLocksCount === 1 ? 'trava ativa' : 'travas ativas'} na agenda`}
            </strong>
            <span>
              {form.modoIntervaloVisitas === 'LIVRE'
                ? `Intervalo sugerido no lote: ${form.intervaloVisitasMinutos} min (sem bloqueio)`
                : form.modoIntervaloVisitas === 'AVISO'
                  ? `Aviso de intervalo: ${form.intervaloVisitasMinutos} min${form.intervaloMesmoBairroMinutos !== null ? ` (${form.intervaloMesmoBairroMinutos} min no mesmo bairro)` : ''} · permite confirmar`
                  : `Bloqueio de intervalo: ${form.intervaloVisitasMinutos} min${form.intervaloMesmoBairroMinutos !== null ? ` (${form.intervaloMesmoBairroMinutos} min no mesmo bairro)` : ''}`}
            </span>
          </div>
        </div>
        <div className="settings-summary-meta">
          {hasChanges ? (
            <span className="settings-unsaved-badge"><AlertTriangle size={14} />Alterações não salvas</span>
          ) : meta.atualizadoEm ? (
            <span className="settings-saved-meta">
              <CheckCircle2 size={14} />Última atualização em {new Date(meta.atualizadoEm).toLocaleString('pt-BR')}
              {meta.atualizadoPor ? ` por ${meta.atualizadoPor}` : ''}
            </span>
          ) : (
            <span className="settings-saved-meta"><Settings size={14} />Usando configuração padrão do sistema</span>
          )}
        </div>
      </section>

      {error && <div className="alert error" role="alert"><AlertTriangle size={16} /><span>{error}</span></div>}
      {notice && <div className="alert success" role="status"><Check size={16} /><span>{notice}</span></div>}

      {loading ? (
        <section className="panel settings-loading">Carregando configurações…</section>
      ) : (
        <div className="settings-sections">
          {/* SEÇÃO 1: INTERVALO ENTRE VISITAS */}
          <section className="panel settings-card">
            <div className="settings-card-head">
              <div className="settings-card-icon"><CalendarClock size={19} /></div>
              <div>
                <h2>Intervalo entre visitas da mesma enfermeira</h2>
                <p>Escolha se o tempo entre uma visita e outra será apenas uma sugestão livre, um aviso com confirmação ou um bloqueio rígido.</p>
              </div>
            </div>

            <div className="settings-mode-grid" role="radiogroup" aria-label="Modo da regra de intervalo entre visitas">
              {modeOptions.map(option => {
                const active = form.modoIntervaloVisitas === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`settings-mode-option ${active ? 'active' : ''}`}
                    onClick={() => setForm(current => ({ ...current, modoIntervaloVisitas: option.value }))}
                  >
                    <div className="settings-mode-top">
                      <strong>{option.title}</strong>
                      <span className={`settings-pill tone-${option.badgeTone}`}>{option.badge}</span>
                    </div>
                    <p>{option.description}</p>
                    <small>{option.example}</small>
                  </button>
                )
              })}
            </div>

            <div className="settings-interval-controls">
              <div className="settings-field-block">
                <label className="input-field" htmlFor="cfg-intervalo-padrao">
                  <span>Tempo entre visitas (minutos)</span>
                  <input
                    id="cfg-intervalo-padrao"
                    type="number"
                    min={0}
                    max={240}
                    step={5}
                    value={form.intervaloVisitasMinutos}
                    onChange={e => setForm(current => ({ ...current, intervaloVisitasMinutos: Math.max(0, Math.min(240, Number(e.target.value) || 0)) }))}
                  />
                </label>
                <div className="settings-preset-row">
                  {INTERVAL_PRESETS.map(mins => (
                    <button
                      key={mins}
                      type="button"
                      className={`settings-preset-btn ${form.intervaloVisitasMinutos === mins ? 'active' : ''}`}
                      onClick={() => setForm(current => ({ ...current, intervaloVisitasMinutos: mins }))}
                    >
                      {mins === 0 ? '0 min (nenhum)' : `${mins} min`}
                    </button>
                  ))}
                </div>
                <p className="settings-help-line">
                  <Info size={14} />
                  {form.intervaloVisitasMinutos === 0
                    ? 'Com 0 min, o lote agendará no mesmo horário inicial e nenhuma janela de intervalo será checada.'
                    : `Exemplo prático: uma visita às 08:00 sugere a próxima às ${formatExampleTime(8 * 60, form.intervaloVisitasMinutos)} (exatamente ${form.intervaloVisitasMinutos} min depois já é aceito).`}
                </p>
              </div>

              <div className="settings-field-block">
                <label className="input-field" htmlFor="cfg-intervalo-bairro">
                  <span>Intervalo reduzido no mesmo bairro (opcional, min)</span>
                  <input
                    id="cfg-intervalo-bairro"
                    type="number"
                    min={0}
                    max={240}
                    step={5}
                    placeholder={`Usar padrão (${form.intervaloVisitasMinutos} min)`}
                    value={form.intervaloMesmoBairroMinutos === null ? '' : form.intervaloMesmoBairroMinutos}
                    onChange={e => {
                      const raw = e.target.value.trim()
                      setForm(current => ({
                        ...current,
                        intervaloMesmoBairroMinutos: raw === '' ? null : Math.max(0, Math.min(240, Number(raw) || 0)),
                      }))
                    }}
                  />
                </label>
                <p className="settings-help-line">
                  <Info size={14} />
                  Deixe em branco para usar o mesmo tempo em qualquer bairro. Se informar por exemplo <strong>45 min</strong>, visitas no mesmo bairro usam 45 min e bairros diferentes usam {form.intervaloVisitasMinutos} min.
                </p>
              </div>
            </div>

            {form.modoIntervaloVisitas === 'BLOQUEIO' && (
              <div className="settings-subtoggle">
                <label className="settings-switch-row">
                  <input
                    type="checkbox"
                    checked={form.permitirExcecaoAdminIntervalo}
                    onChange={e => setForm(current => ({ ...current, permitirExcecaoAdminIntervalo: e.target.checked }))}
                  />
                  <div>
                    <strong>Permitir que administradores liberem exceção no bloqueio rígido</strong>
                    <span>
                      {form.permitirExcecaoAdminIntervalo
                        ? 'Ativo: enfermeiras ficam bloqueadas dentro do intervalo, mas administradores veem o botão “Confirmar mesmo assim” para urgências (registrado na auditoria).'
                        : 'Desativado: o bloqueio rígido vale igualmente para enfermeiras e administradores.'}
                    </span>
                  </div>
                </label>
              </div>
            )}
          </section>

          {/* SEÇÃO 2: TRAVAS DE MARCAÇÃO, REMARCAÇÃO E ATENDIMENTO */}
          <section className="panel settings-card">
            <div className="settings-card-head">
              <div className="settings-card-icon"><ShieldCheck size={19} /></div>
              <div>
                <h2>Travas de marcação, remarcação e atendimento</h2>
                <p>Por padrão todas ficam <strong>liberadas</strong> para não impedir o trabalho da equipe. Ative apenas as travas que desejar exigir.</p>
              </div>
            </div>

            <div className="settings-lock-list">
              {agendaLocks.map(item => {
                const locked = form[item.key]
                return (
                  <div key={item.key} className={`settings-lock-item ${locked ? 'is-locked' : 'is-open'}`}>
                    <div className="settings-lock-header">
                      <div>
                        <div className="settings-lock-title-row">
                          <strong>{item.title}</strong>
                          <span className={`settings-pill ${locked ? 'tone-lock' : 'tone-open'}`}>
                            {locked ? <><Lock size={11} /> Trava ativa</> : <><Unlock size={11} /> Liberado</>}
                          </span>
                        </div>
                        <p className="settings-lock-current">
                          {locked ? item.whenOn : item.whenOff}
                        </p>
                      </div>
                      <label className="settings-toggle-control" aria-label={item.title}>
                        <input
                          type="checkbox"
                          checked={locked}
                          onChange={e => setForm(current => ({ ...current, [item.key]: e.target.checked }))}
                        />
                        <span className="settings-toggle-track" />
                      </label>
                    </div>
                    <div className="settings-lock-compare">
                      <div><small>Quando liberado:</small> {item.whenOff.replace(/^Liberado:\s*/i, '')}</div>
                      <div><small>Quando bloqueado:</small> {item.whenOn.replace(/^Bloqueado:\s*/i, '')}</div>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          {/* SEÇÃO 3: WHATSAPP E PÁGINA PÚBLICA */}
          <section className="panel settings-card">
            <div className="settings-card-head">
              <div className="settings-card-icon is-wa"><WhatsAppIcon size={19} /></div>
              <div>
                <h2>WhatsApp e Página de Confirmação do Cliente</h2>
                <p>Configure o número oficial da central, o texto do convite enviado no WhatsApp e a duração do lembrete de agenda (`.ics`).</p>
              </div>
            </div>

            <div className="settings-two-cols">
              <div className="settings-field-block">
                <label className="input-field" htmlFor="cfg-wa-central">
                  <span>WhatsApp da Central Cuida e Amor</span>
                  <input
                    id="cfg-wa-central"
                    type="tel"
                    inputMode="tel"
                    placeholder="Ex.: 71 99999-9999"
                    value={formatWaInput(form.whatsappCentral)}
                    onChange={e => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 11)
                      setForm(current => ({
                        ...current,
                        whatsappCentral: digits ? (digits.startsWith('55') ? digits : `55${digits}`) : '',
                      }))
                    }}
                  />
                </label>
                <p className="settings-help-line">
                  <Info size={14} />
                  Usado no botão <strong>“Falar com a Cuida e Amor no WhatsApp”</strong> exibido ao cliente na página pública quando ele pede remarcação ou cancelamento.
                </p>
              </div>

              <div className="settings-field-block">
                <label className="input-field" htmlFor="cfg-ics-duracao">
                  <span>Duração da visita no lembrete de calendário (min)</span>
                  <input
                    id="cfg-ics-duracao"
                    type="number"
                    min={15}
                    max={240}
                    step={5}
                    value={form.duracaoCalendarioMinutos}
                    onChange={e => setForm(current => ({ ...current, duracaoCalendarioMinutos: Math.max(15, Math.min(240, Number(e.target.value) || 60)) }))}
                  />
                </label>
                <p className="settings-help-line">
                  <Info size={14} />
                  Define a duração do evento quando o cliente clica em <strong>“Adicionar à minha agenda”</strong> após confirmar a visita.
                </p>
              </div>
            </div>

            <div className="settings-wa-editor">
              <div className="settings-wa-template-col">
                <div className="settings-wa-label-row">
                  <label htmlFor="cfg-wa-template">Modelo da mensagem de convite (WhatsApp)</label>
                  <button
                    type="button"
                    className="link-inline-btn"
                    onClick={() => setForm(current => ({ ...current, mensagemConviteWhatsapp: DEFAULT_WHATSAPP_INVITE_TEMPLATE }))}
                  >
                    Restaurar texto padrão
                  </button>
                </div>
                <textarea
                  id="cfg-wa-template"
                  rows={7}
                  maxLength={2000}
                  value={form.mensagemConviteWhatsapp}
                  onChange={e => setForm(current => ({ ...current, mensagemConviteWhatsapp: e.target.value }))}
                />
                <div className="settings-token-bar">
                  <span>Inserir variável:</span>
                  {WHATSAPP_TOKENS.map(item => (
                    <button key={item.token} type="button" className="settings-token-chip" onClick={() => appendToken(item.token)}>
                      {item.label} <code>{item.token}</code>
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-wa-preview-col">
                <span className="settings-preview-label">Pré-visualização da mensagem</span>
                <div className="settings-wa-bubble">
                  <pre>{whatsappPreview}</pre>
                </div>
              </div>
            </div>
          </section>

          {/* SEÇÃO 4: PRAZOS DE ALERTAS E PENDÊNCIAS */}
          <section className="panel settings-card">
            <div className="settings-card-head">
              <div className="settings-card-icon"><BellRing size={19} /></div>
              <div>
                <h2>Prazos de Alertas e Pendências</h2>
                <p>Define com quanto tempo de antecedência o sistema destaca revisões, escalas e visitas na central de Pendências.</p>
              </div>
            </div>

            <div className="settings-three-cols">
              <div className="settings-field-block">
                <label className="input-field" htmlFor="cfg-alerta-plano">
                  <span>Revisão do Plano de Cuidado (dias antes)</span>
                  <input
                    id="cfg-alerta-plano"
                    type="number"
                    min={1}
                    max={90}
                    value={form.alertaRevisaoPlanoDias}
                    onChange={e => setForm(current => ({ ...current, alertaRevisaoPlanoDias: Math.max(1, Math.min(90, Number(e.target.value) || 14)) }))}
                  />
                </label>
                <p className="settings-help-line">Avisa em Pendências quando a data de revisão do plano estiver a até {form.alertaRevisaoPlanoDias} dias.</p>
              </div>

              <div className="settings-field-block">
                <label className="input-field" htmlFor="cfg-alerta-escala">
                  <span>Término de escala no SoftCare (dias antes)</span>
                  <input
                    id="cfg-alerta-escala"
                    type="number"
                    min={1}
                    max={90}
                    value={form.alertaFimEscalaDias}
                    onChange={e => setForm(current => ({ ...current, alertaFimEscalaDias: Math.max(1, Math.min(90, Number(e.target.value) || 30)) }))}
                  />
                </label>
                <p className="settings-help-line">Sinaliza escalas previstas para encerrar nos próximos {form.alertaFimEscalaDias} dias.</p>
              </div>

              <div className="settings-field-block">
                <label className="input-field" htmlFor="cfg-alerta-proximas">
                  <span>Destaque de próximas visitas (horas antes)</span>
                  <input
                    id="cfg-alerta-proximas"
                    type="number"
                    min={1}
                    max={168}
                    value={form.alertaProximasVisitasHoras}
                    onChange={e => setForm(current => ({ ...current, alertaProximasVisitasHoras: Math.max(1, Math.min(168, Number(e.target.value) || 24)) }))}
                  />
                </label>
                <p className="settings-help-line">Lista em Pendências visitas confirmadas que acontecerão nas próximas {form.alertaProximasVisitasHoras}h.</p>
              </div>
            </div>
          </section>

          {/* SEÇÃO 5: PRONTUÁRIO E IMPRESSÃO */}
          <section className="panel settings-card">
            <div className="settings-card-head">
              <div className="settings-card-icon"><FileText size={19} /></div>
              <div>
                <h2>Prontuário Impresso / PDF</h2>
                <p>Informações institucionais exibidas no rodapé ao imprimir ou gerar o PDF do prontuário clínico.</p>
              </div>
            </div>

            <div className="settings-field-block">
              <label className="input-field" htmlFor="cfg-rodape-prontuario">
                <span>Texto do rodapé institucional</span>
                <input
                  id="cfg-rodape-prontuario"
                  type="text"
                  maxLength={240}
                  value={form.rodapeProntuario}
                  onChange={e => setForm(current => ({ ...current, rodapeProntuario: e.target.value }))}
                  placeholder="Ex.: Cuida e Amor · Atendimento Clínico Domiciliar · (71) 99999-9999"
                />
              </label>
              <p className="settings-help-line">
                <ShieldAlert size={14} />
                Todas as alterações feitas nesta tela são gravadas automaticamente na <strong>Auditoria clínica</strong> com usuário, data e valores alterados.
              </p>
            </div>
          </section>
        </div>
      )}

      <div className="settings-footer-bar">
        <span>{hasChanges ? 'Você possui alterações não salvas.' : 'Todas as configurações estão salvas.'}</span>
        <div className="settings-header-actions">
          <button type="button" className="secondary" onClick={restoreDefaults} disabled={saving || loading}>
            <RotateCcw size={15} />Restaurar padrões
          </button>
          <button type="submit" className="primary" disabled={saving || loading || !hasChanges}>
            <Save size={15} />{saving ? 'Salvando…' : 'Salvar alterações'}
          </button>
        </div>
      </div>
    </form>
  )
}
