import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { requireDeletePermission } from '@/lib/profileAccess'

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string; evolucaoId: string } },
) {
  const denied = await requireDeletePermission(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    const evolucaoId = Number(params.evolucaoId)
    const userId = Number(request.headers.get('x-user-id'))
    if (!Number.isInteger(codCli) || codCli < 1 || !Number.isInteger(evolucaoId) || evolucaoId < 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Registro de evolução inválido.' }, { status: 400 })
    }

    const existing = await prisma.$queryRaw<Array<{ EvolucaoId: number; CodCli: number; DataHora: Date }>>`
      SELECT TOP 1 EvolucaoId, CodCli, DataHora
      FROM AtendimentoClinicoEvolucao
      WHERE EvolucaoId = ${evolucaoId} AND CodCli = ${codCli}
    `
    if (!existing.length) {
      return NextResponse.json({ sucesso: false, mensagem: 'Evolução clínica não encontrada.' }, { status: 404 })
    }

    await prisma.$transaction(async tx => {
      await tx.$executeRaw`
        DELETE FROM AtendimentoClinicoEvolucao
        WHERE EvolucaoId = ${evolucaoId} AND CodCli = ${codCli}
      `
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${userId}, N'EVOLUCAO_EXCLUIDA', N'EVOLUCAO', ${String(evolucaoId)}, ${codCli}, ${`Evolução clínica #${evolucaoId} excluída`})
      `
    })

    return NextResponse.json({ sucesso: true, mensagem: 'Evolução clínica excluída com sucesso.' })
  } catch (error) {
    console.error('Falha ao excluir evolução clínica', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível excluir a evolução clínica.' }, { status: 500 })
  }
}
