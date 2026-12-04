import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { requireActiveClinicalAccess } from '@/lib/profileAccess'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const ALLOWED_CATEGORIES = new Set(['FERIDA_LPP', 'RECEITA', 'EXAME', 'TERMO', 'OUTRO'])
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
const MAX_BASE64_LENGTH = 2_400_000 // ~1.7 MB decoded

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    if (!Number.isInteger(codCli) || codCli < 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Paciente inválido.' }, { status: 400 })
    }
    const rows = await prisma.$queryRaw<Array<Record<string, any>>>`
      SELECT TOP 60 a.AnexoId, a.CodCli, a.EvolucaoId, a.IntercorrenciaId, a.EnfermeiraCodUsu,
        COALESCE(NULLIF(LTRIM(RTRIM(v.NomeCompleto)), ''), s.Usuario, CONCAT(N'Usuário ', a.EnfermeiraCodUsu)) AS Enfermeira,
        v.Coren AS EnfermeiraCoren,
        a.Categoria, a.Titulo, a.Observacao, a.MimeType, a.TamanhoBytes, a.ConteudoBase64, a.CriadoEm
      FROM AtendimentoClinicoAnexo a
      LEFT JOIN Senha s ON s.CodUsu = a.EnfermeiraCodUsu
      LEFT JOIN AtendimentoClinicoAcessoVinculo v ON v.CodUsu = a.EnfermeiraCodUsu
      WHERE a.CodCli = ${codCli} AND a.ExcluidoEm IS NULL
      ORDER BY a.CriadoEm DESC, a.AnexoId DESC
    `
    return NextResponse.json({ sucesso: true, anexos: rows }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao listar anexos clínicos', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar os anexos clínicos.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    const userId = Number(request.headers.get('x-user-id'))
    if (!Number.isInteger(codCli) || codCli < 1 || !Number.isInteger(userId) || userId < 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Paciente ou profissional inválido.' }, { status: 400 })
    }
    let body: Record<string, any>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ sucesso: false, mensagem: 'Requisição inválida.' }, { status: 400 })
    }
    const categoria = String(body.categoria || '').trim().toUpperCase()
    const mimeType = String(body.mimeType || '').trim().toLowerCase()
    const rawBase64 = String(body.conteudoBase64 || '').trim()
    const titulo = String(body.titulo || '').trim().slice(0, 160) || null
    const observacao = String(body.observacao || '').trim().slice(0, 500) || null
    const evolucaoId = Number(body.evolucaoId)
    const validEvoId = Number.isInteger(evolucaoId) && evolucaoId > 0 ? evolucaoId : null
    const intercorrenciaId = Number(body.intercorrenciaId)
    const validInterId = Number.isInteger(intercorrenciaId) && intercorrenciaId > 0 ? intercorrenciaId : null

    if (!ALLOWED_CATEGORIES.has(categoria)) {
      return NextResponse.json({ sucesso: false, mensagem: 'Categoria de anexo inválida.' }, { status: 400 })
    }
    if (!ALLOWED_MIMES.has(mimeType)) {
      return NextResponse.json({ sucesso: false, mensagem: 'Formato não suportado. Use JPG, PNG, WebP ou PDF.' }, { status: 400 })
    }
    const cleanDataUrl = rawBase64.startsWith('data:') ? rawBase64 : `data:${mimeType};base64,${rawBase64}`
    if (!cleanDataUrl.includes(';base64,') || cleanDataUrl.length < 40 || cleanDataUrl.length > MAX_BASE64_LENGTH) {
      return NextResponse.json({ sucesso: false, mensagem: 'Arquivo inválido ou acima do limite permitido (1,5 MB).' }, { status: 400 })
    }
    const approxBytes = Math.round((cleanDataUrl.split(',')[1]?.length || 0) * 0.75)

    const patient = await prisma.$queryRaw<Array<{ CodCli: number }>>`SELECT TOP 1 CodCli FROM CLIENTEs WHERE CodCli = ${codCli}`
    if (!patient.length) {
      return NextResponse.json({ sucesso: false, mensagem: 'Paciente não encontrado.' }, { status: 404 })
    }

    const inserted = await prisma.$transaction(async tx => {
      const rows = await tx.$queryRaw<Array<Record<string, any>>>`
        INSERT INTO AtendimentoClinicoAnexo
          (CodCli, EvolucaoId, IntercorrenciaId, EnfermeiraCodUsu, Categoria, Titulo, Observacao, MimeType, TamanhoBytes, ConteudoBase64)
        OUTPUT INSERTED.AnexoId, INSERTED.CodCli, INSERTED.Categoria, INSERTED.Titulo, INSERTED.Observacao, INSERTED.MimeType, INSERTED.TamanhoBytes, INSERTED.CriadoEm
        VALUES (${codCli}, ${validEvoId}, ${validInterId}, ${userId}, ${categoria}, ${titulo}, ${observacao}, ${mimeType}, ${approxBytes}, ${cleanDataUrl})
      `
      const row = rows[0]!
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${userId}, N'ANEXO_CRIADO', N'ANEXO', ${String(row.AnexoId)}, ${codCli}, ${`${categoria}${titulo ? ` · ${titulo}` : ''}`.slice(0, 480)})
      `
      return row
    })

    return NextResponse.json({ sucesso: true, anexo: inserted }, { status: 201 })
  } catch (error) {
    console.error('Falha ao salvar anexo clínico', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível salvar o anexo clínico.' }, { status: 500 })
  }
}
