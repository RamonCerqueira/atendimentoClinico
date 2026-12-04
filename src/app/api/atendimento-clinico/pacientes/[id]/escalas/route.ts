import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { requireActiveClinicalAccess } from '@/lib/profileAccess'
import { evaluateGeriatricScale, GERIATRIC_SCALES, type GeriatricScaleType } from '@/lib/geriatricScales'

export const dynamic = 'force-dynamic'
export const revalidate = 0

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
      SELECT TOP 80 g.AvaliacaoId, g.CodCli, g.EnfermeiraCodUsu, g.EvolucaoId, g.Tipo,
        g.Pontuacao, g.Classificacao, g.NivelRisco, g.RespostasJson, g.Observacao, g.DataHora,
        COALESCE(NULLIF(LTRIM(RTRIM(v.NomeCompleto)), ''), s.Usuario, CONCAT(N'Usuário ', g.EnfermeiraCodUsu)) AS Enfermeira,
        v.Coren AS EnfermeiraCoren
      FROM AtendimentoClinicoEscalaGeriatrica g
      LEFT JOIN Senha s ON s.CodUsu = g.EnfermeiraCodUsu
      LEFT JOIN AtendimentoClinicoAcessoVinculo v ON v.CodUsu = g.EnfermeiraCodUsu
      WHERE g.CodCli = ${codCli} AND g.ExcluidoEm IS NULL
      ORDER BY g.DataHora DESC, g.AvaliacaoId DESC
    `
    return NextResponse.json({ sucesso: true, avaliacoes: rows }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao carregar escalas geriátricas', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar as escalas geriátricas.' }, { status: 500 })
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

    const tipo = String(body.tipo || '').trim().toUpperCase() as GeriatricScaleType
    if (!(tipo in GERIATRIC_SCALES)) {
      return NextResponse.json({ sucesso: false, mensagem: 'Escala geriátrica inválida.' }, { status: 400 })
    }
    const respostas = body.respostas && typeof body.respostas === 'object' ? body.respostas : {}
    const evaluated = evaluateGeriatricScale(tipo, respostas)
    if (!evaluated) {
      return NextResponse.json({ sucesso: false, mensagem: 'Responda todos os itens da escala antes de salvar.' }, { status: 400 })
    }
    const observacao = String(body.observacao || '').trim().slice(0, 500) || null
    const evolucaoId = Number(body.evolucaoId)
    const validEvoId = Number.isInteger(evolucaoId) && evolucaoId > 0 ? evolucaoId : null

    const patient = await prisma.$queryRaw<Array<{ CodCli: number }>>`SELECT TOP 1 CodCli FROM CLIENTEs WHERE CodCli = ${codCli}`
    if (!patient.length) {
      return NextResponse.json({ sucesso: false, mensagem: 'Paciente não encontrado.' }, { status: 404 })
    }

    const inserted = await prisma.$transaction(async tx => {
      const rows = await tx.$queryRaw<Array<Record<string, any>>>`
        INSERT INTO AtendimentoClinicoEscalaGeriatrica
          (CodCli, EnfermeiraCodUsu, EvolucaoId, Tipo, Pontuacao, Classificacao, NivelRisco, RespostasJson, Observacao)
        OUTPUT INSERTED.AvaliacaoId, INSERTED.CodCli, INSERTED.Tipo, INSERTED.Pontuacao, INSERTED.Classificacao, INSERTED.NivelRisco, INSERTED.Observacao, INSERTED.DataHora
        VALUES (${codCli}, ${userId}, ${validEvoId}, ${tipo}, ${evaluated.pontuacao}, ${evaluated.classificacao}, ${evaluated.nivelRisco}, ${JSON.stringify(respostas)}, ${observacao})
      `
      const row = rows[0]!
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${userId}, N'ESCALA_GERIATRICA_CRIADA', N'ESCALA_GERIATRICA', ${String(row.AvaliacaoId)}, ${codCli}, ${`${tipo}: ${evaluated.pontuacao} pts (${evaluated.classificacao})`.slice(0, 480)})
      `
      return row
    })

    return NextResponse.json({ sucesso: true, avaliacao: inserted }, { status: 201 })
  } catch (error) {
    console.error('Falha ao salvar escala geriátrica', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível salvar a avaliação.' }, { status: 500 })
  }
}
