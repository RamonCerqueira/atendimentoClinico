import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { hasPrivilegedAccess, requireDeletePermission } from '@/lib/profileAccess'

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

    let motivo: string | null = null
    try {
      const body = await request.json()
      motivo = String(body?.motivo || '').trim().slice(0, 300) || null
    } catch {
      motivo = String(request.nextUrl.searchParams.get('motivo') || '').trim().slice(0, 300) || null
    }

    const existing = await prisma.$queryRaw<Array<{
      EvolucaoId: number
      CodCli: number
      EnfermeiraCodUsu: number
      VisitaId: number | null
      DataHora: Date
      PressaoArterial: string | null
      Spo2: string | null
      CondicaoGeral: string | null
    }>>`
      SELECT TOP 1 EvolucaoId, CodCli, EnfermeiraCodUsu, VisitaId, DataHora, PressaoArterial, Spo2, CondicaoGeral
      FROM AtendimentoClinicoEvolucao
      WHERE EvolucaoId = ${evolucaoId} AND CodCli = ${codCli} AND ExcluidoEm IS NULL
    `
    const row = existing[0]
    if (!row) {
      return NextResponse.json({ sucesso: false, mensagem: 'Evolução clínica não encontrada.' }, { status: 404 })
    }
    if (!hasPrivilegedAccess(request) && Number(row.EnfermeiraCodUsu) !== userId) {
      return NextResponse.json({ sucesso: false, mensagem: 'Você só pode excluir suas próprias evoluções clínicas.' }, { status: 403 })
    }

    const snapshot = [
      row.PressaoArterial ? `PA:${row.PressaoArterial}` : null,
      row.Spo2 ? `SpO2:${row.Spo2}` : null,
      row.CondicaoGeral ? `Cond:${row.CondicaoGeral}` : null,
    ].filter(Boolean).join(', ')
    const detailText = `Evolução #${evolucaoId} arquivada (soft-delete)${snapshot ? ` [${snapshot}]` : ''}${motivo ? ` · Motivo: ${motivo}` : ''}`.slice(0, 480)

    await prisma.$transaction(async tx => {
      await tx.$executeRaw`
        UPDATE AtendimentoClinicoEvolucao
        SET ExcluidoEm = SYSUTCDATETIME(), ExcluidoPor = ${userId}, MotivoExclusao = ${motivo || 'Excluída pela administração'}
        WHERE EvolucaoId = ${evolucaoId} AND CodCli = ${codCli} AND ExcluidoEm IS NULL
      `
      if (row.VisitaId != null) {
        const remaining = await tx.$queryRaw<Array<{ Total: number }>>`
          SELECT COUNT(1) AS Total
          FROM AtendimentoClinicoEvolucao
          WHERE VisitaId = ${Number(row.VisitaId)} AND ExcluidoEm IS NULL
        `
        if (Number(remaining[0]?.Total || 0) === 0) {
          await tx.$executeRaw`
            UPDATE AtendimentoClinicoVisita
            SET Status = N'EM_ATENDIMENTO', FinalizadoEm = NULL
            WHERE VisitaId = ${Number(row.VisitaId)} AND Status = N'REALIZADA' AND ExcluidoEm IS NULL
          `
        }
      }
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${userId}, N'EVOLUCAO_EXCLUIDA', N'EVOLUCAO', ${String(evolucaoId)}, ${codCli}, ${detailText})
      `
    })

    return NextResponse.json({ sucesso: true, mensagem: 'Evolução clínica arquivada com histórico preservado em auditoria.' })
  } catch (error) {
    console.error('Falha ao excluir evolução clínica', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível excluir a evolução clínica.' }, { status: 500 })
  }
}
