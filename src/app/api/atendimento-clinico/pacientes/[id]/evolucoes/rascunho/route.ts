import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { hasPrivilegedAccess, requireActiveClinicalAccess } from '@/lib/profileAccess'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    const userId = Number(request.headers.get('x-user-id'))
    const requestedVisit = Number(request.nextUrl.searchParams.get('visitaId'))
    const requestedNurse = Number(request.nextUrl.searchParams.get('enfermeiraCodUsu'))
    const isAdmin = hasPrivilegedAccess(request)
    if (!Number.isInteger(codCli) || codCli < 1 || !Number.isInteger(userId)) return NextResponse.json({ sucesso: false, mensagem: 'Paciente inválido' }, { status: 400 })
    const validVisit = Number.isInteger(requestedVisit) && requestedVisit > 0 ? requestedVisit : null
    const targetUserId = isAdmin && Number.isInteger(requestedNurse) && requestedNurse > 0 ? requestedNurse : userId

    let rows = validVisit
      ? await prisma.$queryRaw<Array<Record<string, any>>>`
          SELECT TOP 1 r.Dados, r.AtualizadoEm, r.VisitaId, r.EnfermeiraCodUsu, s.Usuario AS EnfermeiraNome
          FROM AtendimentoClinicoRascunho r
          LEFT JOIN Senha s ON s.CodUsu = r.EnfermeiraCodUsu
          WHERE r.CodCli=${codCli} AND r.EnfermeiraCodUsu=${targetUserId} AND r.VisitaId=${validVisit}
        `
      : await prisma.$queryRaw<Array<Record<string, any>>>`
          SELECT TOP 1 r.Dados, r.AtualizadoEm, r.VisitaId, r.EnfermeiraCodUsu, s.Usuario AS EnfermeiraNome
          FROM AtendimentoClinicoRascunho r
          LEFT JOIN Senha s ON s.CodUsu = r.EnfermeiraCodUsu
          WHERE r.CodCli=${codCli} AND r.EnfermeiraCodUsu=${targetUserId} AND r.VisitaId IS NULL
        `

    // Fallback: se não encontrou na chave exata (VisitaId vs NULL ou visita remarcada), busca o rascunho mais recente do mesmo paciente e profissional
    if (!rows.length) {
      rows = await prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT TOP 1 r.Dados, r.AtualizadoEm, r.VisitaId, r.EnfermeiraCodUsu, s.Usuario AS EnfermeiraNome
        FROM AtendimentoClinicoRascunho r
        LEFT JOIN Senha s ON s.CodUsu = r.EnfermeiraCodUsu
        WHERE r.CodCli=${codCli} AND r.EnfermeiraCodUsu=${targetUserId}
        ORDER BY r.AtualizadoEm DESC
      `
    }

    // Fallback para administradores: permite visualizar o rascunho mais recente de outra enfermeira neste paciente
    if (!rows.length && isAdmin && targetUserId === userId) {
      rows = validVisit
        ? await prisma.$queryRaw<Array<Record<string, any>>>`
            SELECT TOP 1 r.Dados, r.AtualizadoEm, r.VisitaId, r.EnfermeiraCodUsu, s.Usuario AS EnfermeiraNome
            FROM AtendimentoClinicoRascunho r
            LEFT JOIN Senha s ON s.CodUsu = r.EnfermeiraCodUsu
            WHERE r.CodCli=${codCli}
            ORDER BY CASE WHEN r.VisitaId=${validVisit} THEN 0 ELSE 1 END, r.AtualizadoEm DESC
          `
        : await prisma.$queryRaw<Array<Record<string, any>>>`
            SELECT TOP 1 r.Dados, r.AtualizadoEm, r.VisitaId, r.EnfermeiraCodUsu, s.Usuario AS EnfermeiraNome
            FROM AtendimentoClinicoRascunho r
            LEFT JOIN Senha s ON s.CodUsu = r.EnfermeiraCodUsu
            WHERE r.CodCli=${codCli}
            ORDER BY r.AtualizadoEm DESC
          `
    }

    let dados = null
    if (rows[0]?.Dados) { try { dados = JSON.parse(String(rows[0].Dados)) } catch { dados = null } }
    const ownerId = rows[0]?.EnfermeiraCodUsu !== undefined ? Number(rows[0].EnfermeiraCodUsu) : null
    return NextResponse.json({
      sucesso: true,
      dados,
      atualizadoEm: rows[0]?.AtualizadoEm || null,
      origemVisitaId: rows[0]?.VisitaId !== undefined && rows[0]?.VisitaId !== null ? Number(rows[0].VisitaId) : null,
      enfermeiraCodUsu: ownerId,
      enfermeiraNome: rows[0]?.EnfermeiraNome || null,
      somenteLeitura: ownerId !== null && ownerId !== userId,
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao carregar rascunho clínico', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível recuperar o rascunho clínico' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    const userId = Number(request.headers.get('x-user-id'))
    let body: Record<string, any>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ sucesso: false, mensagem: 'Requisição inválida.' }, { status: 400 })
    }
    const visitId = Number(body.visitaId)
    const validVisitId = Number.isInteger(visitId) && visitId > 0 ? visitId : null
    if (!Number.isInteger(codCli) || codCli < 1 || !Number.isInteger(userId)) return NextResponse.json({ sucesso: false, mensagem: 'Paciente ou profissional inválido' }, { status: 400 })
    const patient = await prisma.$queryRaw<Array<{ CodCli: number }>>`SELECT TOP 1 CodCli FROM CLIENTEs WHERE CodCli=${codCli}`
    if (!patient.length) return NextResponse.json({ sucesso: false, mensagem: 'Paciente não encontrado' }, { status: 404 })
    if (validVisitId) {
      const visits = await prisma.$queryRaw<Array<{ VisitaId: number; EnfermeiraCodUsu: number }>>`
        SELECT TOP 1 VisitaId, EnfermeiraCodUsu FROM AtendimentoClinicoVisita WHERE VisitaId=${validVisitId} AND CodCli=${codCli} AND ExcluidoEm IS NULL
      `
      if (!visits.length || (!hasPrivilegedAccess(request) && Number(visits[0].EnfermeiraCodUsu) !== userId)) {
        return NextResponse.json({ sucesso: false, mensagem: 'A visita não pertence a este profissional e paciente' }, { status: 403 })
      }
    }
    const dados = JSON.stringify(body.dados ?? body.form ?? null)
    if (!dados || dados.length > 40000) return NextResponse.json({ sucesso: false, mensagem: 'O rascunho está vazio ou excede o limite permitido' }, { status: 400 })
    // Upsert atômico sob lock para evitar erro 500 de chave duplicada em auto-saves simultâneos
    await prisma.$transaction(async tx => {
      const existing = validVisitId
        ? await tx.$queryRaw<Array<{ RascunhoId: number }>>`
            SELECT TOP 1 RascunhoId FROM AtendimentoClinicoRascunho WITH (UPDLOCK, HOLDLOCK)
            WHERE CodCli=${codCli} AND EnfermeiraCodUsu=${userId} AND VisitaId=${validVisitId}
          `
        : await tx.$queryRaw<Array<{ RascunhoId: number }>>`
            SELECT TOP 1 RascunhoId FROM AtendimentoClinicoRascunho WITH (UPDLOCK, HOLDLOCK)
            WHERE CodCli=${codCli} AND EnfermeiraCodUsu=${userId} AND VisitaId IS NULL
          `
      if (existing.length) {
        await tx.$executeRaw`UPDATE AtendimentoClinicoRascunho SET Dados=${dados}, AtualizadoEm=SYSUTCDATETIME() WHERE RascunhoId=${existing[0]!.RascunhoId}`
      } else {
        await tx.$executeRaw`INSERT INTO AtendimentoClinicoRascunho (CodCli, EnfermeiraCodUsu, VisitaId, Dados) VALUES (${codCli}, ${userId}, ${validVisitId}, ${dados})`
      }
      if (validVisitId) {
        await tx.$executeRaw`DELETE FROM AtendimentoClinicoRascunho WHERE CodCli=${codCli} AND EnfermeiraCodUsu=${userId} AND VisitaId IS NULL`
      }
    }, { isolationLevel: 'Serializable' })
    return NextResponse.json({ sucesso: true, salvoEm: new Date().toISOString() }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao persistir rascunho clínico', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível salvar o rascunho clínico' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    const userId = Number(request.headers.get('x-user-id'))
    if (!Number.isInteger(codCli) || codCli < 1 || !Number.isInteger(userId)) {
      return NextResponse.json({ sucesso: false, mensagem: 'Paciente ou profissional inválido' }, { status: 400 })
    }
    const visitId = Number(request.nextUrl.searchParams.get('visitaId'))
    if (Number.isInteger(visitId) && visitId > 0) {
      await prisma.$executeRaw`DELETE FROM AtendimentoClinicoRascunho WHERE CodCli=${codCli} AND EnfermeiraCodUsu=${userId} AND (VisitaId=${visitId} OR VisitaId IS NULL)`
    } else {
      await prisma.$executeRaw`DELETE FROM AtendimentoClinicoRascunho WHERE CodCli=${codCli} AND EnfermeiraCodUsu=${userId} AND VisitaId IS NULL`
    }
    return NextResponse.json({ sucesso: true })
  } catch (error) {
    console.error('Falha ao remover rascunho clínico', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível remover o rascunho clínico' }, { status: 500 })
  }
}
