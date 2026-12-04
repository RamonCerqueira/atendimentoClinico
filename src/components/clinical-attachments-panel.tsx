'use client'

import { useState } from 'react'
import { Camera, FileText, Image as ImageIcon, Plus, Trash2, Upload, X } from 'lucide-react'

export type ClinicalAttachment = {
  AnexoId: number
  CodCli: number
  EvolucaoId?: number | null
  IntercorrenciaId?: number | null
  Enfermeira?: string | null
  EnfermeiraCoren?: string | null
  Categoria: string
  Titulo?: string | null
  Observacao?: string | null
  MimeType: string
  TamanhoBytes: number
  ConteudoBase64: string
  CriadoEm: string
}

const CATEGORIES = [
  { key: 'FERIDA_LPP', label: 'Ferida / LPP' },
  { key: 'RECEITA', label: 'Receita médica' },
  { key: 'EXAME', label: 'Exame / Laudo' },
  { key: 'TERMO', label: 'Termo / Documento' },
  { key: 'OUTRO', label: 'Outro anexo' },
] as const

const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(CATEGORIES.map(c => [c.key, c.label]))

async function compressImageToBase64(file: File): Promise<{ dataUrl: string; mimeType: string }> {
  if (file.type === 'application/pdf') {
    if (file.size > 1_500_000) throw new Error('PDF acima de 1,5 MB. Reduza o tamanho antes de enviar.')
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'))
      reader.readAsDataURL(file)
    })
    return { dataUrl, mimeType: 'application/pdf' }
  }
  const imgUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Imagem inválida ou corrompida.'))
      el.src = imgUrl
    })
    const maxDim = 1280
    let { width, height } = img
    if (width > maxDim || height > maxDim) {
      if (width >= height) {
        height = Math.round((height * maxDim) / width)
        width = maxDim
      } else {
        width = Math.round((width * maxDim) / height)
        height = maxDim
      }
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Não foi possível processar a imagem neste navegador.')
    ctx.drawImage(img, 0, 0, width, height)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.78)
    if (dataUrl.length > 2_300_000) {
      return { dataUrl: canvas.toDataURL('image/jpeg', 0.6), mimeType: 'image/jpeg' }
    }
    return { dataUrl, mimeType: 'image/jpeg' }
  } finally {
    URL.revokeObjectURL(imgUrl)
  }
}

export default function ClinicalAttachmentsPanel({
  patientId,
  attachments,
  canDelete = false,
  onChanged,
  compact = false,
}: {
  patientId: number
  attachments: ClinicalAttachment[]
  canDelete?: boolean
  onChanged: () => void | Promise<void>
  compact?: boolean
}) {
  const [showForm, setShowForm] = useState(false)
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL')
  const [categoria, setCategoria] = useState<string>('FERIDA_LPP')
  const [titulo, setTitulo] = useState('')
  const [observacao, setObservacao] = useState('')
  const [preview, setPreview] = useState<{ dataUrl: string; mimeType: string; name: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [lightbox, setLightbox] = useState<ClinicalAttachment | null>(null)

  const filtered = categoryFilter === 'ALL'
    ? attachments
    : attachments.filter(item => item.Categoria === categoryFilter)

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setError('')
    try {
      const processed = await compressImageToBase64(file)
      setPreview({ ...processed, name: file.name })
      if (!titulo.trim()) {
        setTitulo(file.name.replace(/\.[^.]+$/, '').slice(0, 80))
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível preparar o arquivo.')
    }
  }

  async function handleUpload(event: React.FormEvent) {
    event.preventDefault()
    if (!preview) {
      setError('Selecione uma foto ou PDF antes de salvar.')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const res = await fetch(`/api/atendimento-clinico/pacientes/${patientId}/anexos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoria,
          titulo: titulo.trim() || undefined,
          observacao: observacao.trim() || undefined,
          mimeType: preview.mimeType,
          conteudoBase64: preview.dataUrl,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.mensagem || 'Não foi possível salvar o anexo.')
      setPreview(null)
      setTitulo('')
      setObservacao('')
      setShowForm(false)
      setNotice('Anexo salvo no prontuário com compressão automática.')
      await onChanged()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível salvar o anexo.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(item: ClinicalAttachment) {
    const motivo = window.prompt(`Motivo da exclusão do anexo "${item.Titulo || CATEGORY_LABEL[item.Categoria] || item.Categoria}" (opcional — ficará na auditoria):`, '')
    if (motivo === null) return
    setError('')
    setNotice('')
    try {
      const res = await fetch(`/api/atendimento-clinico/pacientes/${patientId}/anexos/${item.AnexoId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivo: motivo.trim() || undefined }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.mensagem || 'Não foi possível excluir o anexo.')
      setNotice('Anexo arquivado na auditoria.')
      if (lightbox?.AnexoId === item.AnexoId) setLightbox(null)
      await onChanged()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível excluir o anexo.')
    }
  }

  return (
    <section className={`panel attachments-panel ${compact ? 'is-compact' : ''}`}>
      <div className="panel-heading">
        <div>
          <h2><Camera size={18} /> Fotos & Anexos clínicos</h2>
          <p>Registro fotográfico de feridas/LPP, receitas médicas e exames (comprimido automaticamente no aparelho).</p>
        </div>
        <button type="button" className={showForm ? 'secondary small' : 'primary small'} onClick={() => { setShowForm(v => !v); setError('') }}>
          {showForm ? <><X size={15} />Fechar</> : <><Plus size={15} />Adicionar foto / PDF</>}
        </button>
      </div>

      {error && <div className="alert error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      {notice && <div className="alert success" role="status" style={{ marginBottom: 12 }}>{notice}</div>}

      {showForm && (
        <form onSubmit={handleUpload} className="attachment-upload-form">
          <div className="attachment-form-grid">
            <label className="input-field">
              <span>Categoria</span>
              <select value={categoria} onChange={e => setCategoria(e.target.value)}>
                {CATEGORIES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </label>
            <label className="input-field">
              <span>Título / região anatômica</span>
              <input value={titulo} onChange={e => setTitulo(e.target.value)} maxLength={160} placeholder="Ex.: LPP região sacra · Receita geriatra" />
            </label>
          </div>
          <label className="input-field">
            <span>Observação clínica (opcional)</span>
            <input value={observacao} onChange={e => setObservacao(e.target.value)} maxLength={500} placeholder="Ex.: Aspecto de granulação, bordas íntegras, troca de curativo…" />
          </label>
          <div className="attachment-file-picker">
            <label className="secondary small attachment-file-btn">
              <Upload size={15} />
              <span>{preview ? `Trocar arquivo (${preview.name})` : 'Tirar foto ou escolher imagem / PDF'}</span>
              <input type="file" accept="image/*,application/pdf" capture="environment" onChange={handleFileChange} hidden />
            </label>
            {preview && preview.mimeType.startsWith('image/') && (
              <img src={preview.dataUrl} alt="Pré-visualização" className="attachment-upload-thumb" />
            )}
            {preview && preview.mimeType === 'application/pdf' && (
              <span className="attachment-pdf-chip"><FileText size={14} /> PDF pronto para envio</span>
            )}
          </div>
          <div className="modal-footer">
            <button type="button" className="secondary small" onClick={() => { setShowForm(false); setPreview(null) }}>Cancelar</button>
            <button type="submit" className="primary small" disabled={saving || !preview}>
              {saving ? 'Enviando…' : 'Salvar no prontuário'}
            </button>
          </div>
        </form>
      )}

      <div className="attachment-filter-chips">
        <button type="button" className={categoryFilter === 'ALL' ? 'active' : ''} onClick={() => setCategoryFilter('ALL')}>
          Todos ({attachments.length})
        </button>
        {CATEGORIES.map(c => {
          const count = attachments.filter(item => item.Categoria === c.key).length
          return (
            <button key={c.key} type="button" className={categoryFilter === c.key ? 'active' : ''} onClick={() => setCategoryFilter(c.key)}>
              {c.label} ({count})
            </button>
          )
        })}
      </div>

      {filtered.length ? (
        <div className="attachment-gallery">
          {filtered.map(item => {
            const isImage = item.MimeType.startsWith('image/')
            return (
              <article key={item.AnexoId} className="attachment-card">
                <button type="button" className="attachment-thumb-btn" onClick={() => setLightbox(item)}>
                  {isImage ? (
                    <img src={item.ConteudoBase64} alt={item.Titulo || item.Categoria} />
                  ) : (
                    <div className="attachment-pdf-placeholder">
                      <FileText size={28} />
                      <span>PDF</span>
                    </div>
                  )}
                  <span className="attachment-cat-badge">{CATEGORY_LABEL[item.Categoria] || item.Categoria}</span>
                </button>
                <div className="attachment-meta">
                  <strong>{item.Titulo || CATEGORY_LABEL[item.Categoria] || 'Anexo clínico'}</strong>
                  <small>
                    {new Date(item.CriadoEm).toLocaleDateString('pt-BR')} · {item.Enfermeira || 'Equipe clínica'}
                    {item.EnfermeiraCoren ? ` (${item.EnfermeiraCoren})` : ''}
                  </small>
                  {item.Observacao && <p>{item.Observacao}</p>}
                  {canDelete && (
                    <button type="button" className="danger-ghost-btn" onClick={() => void handleDelete(item)}>
                      <Trash2 size={13} />Excluir
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="history-empty">
          <div className="empty-icon"><ImageIcon size={20} /></div>
          <span>Nenhum anexo registrado nesta categoria.</span>
        </div>
      )}

      {lightbox && (
        <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setLightbox(null) }}>
          <section className="attachment-lightbox" role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <span className="eyebrow">{CATEGORY_LABEL[lightbox.Categoria] || lightbox.Categoria}</span>
                <h2>{lightbox.Titulo || 'Anexo clínico'}</h2>
                <p>{new Date(lightbox.CriadoEm).toLocaleString('pt-BR')} · {lightbox.Enfermeira || 'Equipe clínica'}{lightbox.EnfermeiraCoren ? ` · ${lightbox.EnfermeiraCoren}` : ''}</p>
              </div>
              <button type="button" className="icon-button" onClick={() => setLightbox(null)} aria-label="Fechar"><X size={18} /></button>
            </div>
            <div className="attachment-lightbox-body">
              {lightbox.MimeType.startsWith('image/') ? (
                <img src={lightbox.ConteudoBase64} alt={lightbox.Titulo || 'Anexo'} />
              ) : (
                <iframe src={lightbox.ConteudoBase64} title={lightbox.Titulo || 'PDF clínico'} />
              )}
              {lightbox.Observacao && <p className="attachment-lightbox-note">{lightbox.Observacao}</p>}
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
