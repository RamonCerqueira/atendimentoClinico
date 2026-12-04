import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { hasPrivilegedAccess, requireActiveClinicalAccess, requireDeletePermission } from '@/lib/profileAccess'

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const id = Number(params.id)
    const userId = Number(request.headers.get('x-user-id'))
    let body: Record<string, any>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ sucesso: false, mensagem: 'Requisição inválida.' }, { status: 400 })
    }
    if (!Number.isInteger(id) || id < 1) return NextResponse.json({ sucesso: false, mensagem: 'Registro inválido.' }, { status: 400 })
    const current = await prisma.$queryRaw<Array<{ IntercorrenciaId: number; CodCli: number; EnfermeiraCodUsu: number; Status: string }>>`
      SELECT TOP 1 IntercorrenciaId, CodCli, EnfermeiraCodUsu, Status
      FROM AtendimentoClinicoIntercorrencia
      WHERE IntercorrenciaId=${id} AND ExcluidoEm IS NULL
    `
    if (!current.length) return NextResponse.json({ sucesso: false, mensagem: 'Intercorrência não encontrada.' }, { status: 404 })
    if (!hasPrivilegedAccess(request) && Number(current[0].EnfermeiraCodUsu) !== userId) {
      return NextResponse.json({ sucesso: false, mensagem: 'Só é possível atualizar suas próprias intercorrências.' }, { status: 403 })
    }
    const allowed = ['ABERTA', 'EM_ACOMPANHAMENTO', 'RESOLVIDA']
    const status = String(body.status || current[0].Status).toUpperCase()
    if (!allowed.includes(status)) return NextResponse.json({ sucesso: false, mensagem: 'Status inválido.' }, { status: 400 })
    const conduta = body.conduta === undefined ? null : String(body.conduta || '').trim().slice(0, 10000) || null
    const encaminhamento = body.encaminhamento === undefined ? null : String(body.encaminhamento || '').trim().slice(0, 300) || null
    const comunicados = body.comunicados === undefined ? null : String(body.comunicados || '').trim().slice(0, 300) || null
    const desfecho = body.desfecho === undefined ? null : String(body.desfecho || '').trim().slice(0, 4000) || null
    const auditDetail = [
      `Status: ${status}`,
      comunicados ? `Comunicados: ${comunicados}` : null,
      desfecho ? `Desfecho: ${desfecho.slice(0, 200)}` : null,
    ].filter(Boolean).join(' · ').slice(0, 480)
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`
        UPDATE AtendimentoClinicoIntercorrencia
        SET Status=${status},
            Conduta=COALESCE(${conduta}, Conduta),
            Encaminhamento=COALESCE(${encaminhamento}, Encaminhamento),
            Comunicados=COALESCE(${comunicados}, Comunicados),
            Desfecho=COALESCE(${desfecho}, Desfecho),
            ResolvidaEm=CASE WHEN ${status}=N'RESOLVIDA' THEN COALESCE(ResolvidaEm,SYSUTCDATETIME()) ELSE NULL END,
            ResolvidaPor=CASE WHEN ${status}=N'RESOLVIDA' THEN ${userId} ELSE NULL END
        WHERE IntercorrenciaId=${id} AND ExcluidoEm IS NULL
      `
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${userId}, ${status === 'RESOLVIDA' ? 'INTERCORRENCIA_RESOLVIDA' : 'INTERCORRENCIA_ATUALIZADA'}, N'INTERCORRENCIA', ${String(id)}, ${Number(current[0]!.CodCli)}, ${auditDetail})
      `
    })
    return NextResponse.json({ sucesso: true })
  } catch (error) {
    console.error('Falha ao atualizar intercorrência clínica', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível atualizar a intercorrência.' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireDeletePermission(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const id = Number(params.id)
    const userId = Number(request.headers.get('x-user-id'))
    if (!Number.isInteger(id) || id < 1) return NextResponse.json({ sucesso: false, mensagem: 'Registro inválido.' }, { status: 400 })
    let motivo: string | null = null
    try {
      const body = await request.json()
      motivo = String(body?.motivo || '').trim().slice(0, 300) || null
    } catch {
      motivo = String(request.nextUrl.searchParams.get('motivo') || '').trim().slice(0, 300) || null
    }

    const current = await prisma.$queryRaw<Array<{ IntercorrenciaId: number; CodCli: number; EnfermeiraCodUsu: number; Categoria: string; Gravidade: string }>>`
      SELECT TOP 1 IntercorrenciaId, CodCli, EnfermeiraCodUsu, Categoria, Gravidade
      FROM AtendimentoClinicoIntercorrencia
      WHERE IntercorrenciaId=${id} AND ExcluidoEm IS NULL
    `
    if (!current.length) return NextResponse.json({ sucesso: false, mensagem: 'Intercorrência não encontrada.' }, { status: 404 })
    if (!hasPrivilegedAccess(request) && Number(current[0]!.EnfermeiraCodUsu) !== userId) {
      return NextResponse.json({ sucesso: false, mensagem: 'Você só pode excluir suas próprias intercorrências.' }, { status: 403 })
    }

    const detailText = `Intercorrência #${id} (${current[0]!.Categoria} / ${current[0]!.Gravidade}) arquivada (soft-delete)${motivo ? ` · Motivo: ${motivo}` : ''}`.slice(0, 480)
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`
        UPDATE AtendimentoClinicoIntercorrencia
        SET ExcluidoEm = SYSUTCDATETIME(), ExcluidoPor = ${userId}, MotivoExclusao = ${motivo || 'Excluída pela administração'}
        WHERE IntercorrenciaId = ${id} AND ExcluidoEm IS NULL
      `
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${userId}, N'INTERCORRENCIA_EXCLUIDA', N'INTERCORRENCIA', ${String(id)}, ${Number(current[0]!.CodCli)}, ${detailText})
      `
    })
    return NextResponse.json({ sucesso: true, mensagem: 'Intercorrência arquivada com registro preservado em auditoria.' })
  } catch (error) {
    console.error('Falha ao excluir intercorrência clínica', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível excluir a intercorrência.' }, { status: 500 })
  }
}
