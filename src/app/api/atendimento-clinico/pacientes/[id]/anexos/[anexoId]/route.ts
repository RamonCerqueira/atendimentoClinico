import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { hasPrivilegedAccess, requireDeletePermission } from '@/lib/profileAccess'

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string; anexoId: string } },
) {
  const denied = await requireDeletePermission(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    const anexoId = Number(params.anexoId)
    const userId = Number(request.headers.get('x-user-id'))
    if (!Number.isInteger(codCli) || codCli < 1 || !Number.isInteger(anexoId) || anexoId < 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Anexo inválido.' }, { status: 400 })
    }
    let motivo: string | null = null
    try {
      const body = await request.json()
      motivo = String(body?.motivo || '').trim().slice(0, 300) || null
    } catch {
      motivo = null
    }

    const existing = await prisma.$queryRaw<Array<{ AnexoId: number; EnfermeiraCodUsu: number; Categoria: string; Titulo: string | null }>>`
      SELECT TOP 1 AnexoId, EnfermeiraCodUsu, Categoria, Titulo
      FROM AtendimentoClinicoAnexo
      WHERE AnexoId = ${anexoId} AND CodCli = ${codCli} AND ExcluidoEm IS NULL
    `
    if (!existing.length) {
      return NextResponse.json({ sucesso: false, mensagem: 'Anexo não encontrado.' }, { status: 404 })
    }
    if (!hasPrivilegedAccess(request) && Number(existing[0]!.EnfermeiraCodUsu) !== userId) {
      return NextResponse.json({ sucesso: false, mensagem: 'Você só pode excluir seus próprios anexos.' }, { status: 403 })
    }

    const detail = `Anexo #${anexoId} (${existing[0]!.Categoria}${existing[0]!.Titulo ? ` · ${existing[0]!.Titulo}` : ''}) arquivado${motivo ? ` · Motivo: ${motivo}` : ''}`.slice(0, 480)
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`
        UPDATE AtendimentoClinicoAnexo
        SET ExcluidoEm = SYSUTCDATETIME(), ExcluidoPor = ${userId}, MotivoExclusao = ${motivo || 'Excluído pela administração'}
        WHERE AnexoId = ${anexoId} AND CodCli = ${codCli} AND ExcluidoEm IS NULL
      `
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${userId}, N'ANEXO_EXCLUIDO', N'ANEXO', ${String(anexoId)}, ${codCli}, ${detail})
      `
    })

    return NextResponse.json({ sucesso: true, mensagem: 'Anexo arquivado na auditoria.' })
  } catch (error) {
    console.error('Falha ao excluir anexo clínico', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível excluir o anexo.' }, { status: 500 })
  }
}
