import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { hasPrivilegedAccess, requireActiveClinicalAccess, requireDeletePermission } from '@/lib/profileAccess'

function summarizeChange(label: string, before: unknown, after: unknown): string | null {
  const norm = (v: unknown) => {
    if (v === null || v === undefined) return ''
    return String(v).trim()
  }
  const b = norm(before)
  const a = norm(after)
  if (b === a) return null
  const clip = (s: string) => (s.length > 36 ? `${s.slice(0, 33)}…` : s)
  if (!b) return `${label}: "${clip(a)}"`
  if (!a) return `${label}: removido`
  return `${label}: "${clip(b)}" → "${clip(a)}"`
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string; evolucaoId: string } },
) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    const evolucaoId = Number(params.evolucaoId)
    const userId = Number(request.headers.get('x-user-id'))
    if (!Number.isInteger(codCli) || codCli < 1 || !Number.isInteger(evolucaoId) || evolucaoId < 1 || !Number.isInteger(userId) || userId < 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Registro de evolução inválido.' }, { status: 400 })
    }

    let body: Record<string, any>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ sucesso: false, mensagem: 'Requisição inválida.' }, { status: 400 })
    }

    const existingRows = await prisma.$queryRaw<Array<Record<string, any>>>`
      SELECT TOP 1 e.*, s.Usuario AS AutorOriginal
      FROM AtendimentoClinicoEvolucao e
      LEFT JOIN Senha s ON s.CodUsu = e.EnfermeiraCodUsu
      WHERE e.EvolucaoId = ${evolucaoId} AND e.CodCli = ${codCli} AND e.ExcluidoEm IS NULL
    `
    const existing = existingRows[0]
    if (!existing) {
      return NextResponse.json({ sucesso: false, mensagem: 'Evolução clínica não encontrada.' }, { status: 404 })
    }
    if (!hasPrivilegedAccess(request) && Number(existing.EnfermeiraCodUsu) !== userId) {
      return NextResponse.json({ sucesso: false, mensagem: 'Você só pode editar suas próprias evoluções clínicas.' }, { status: 403 })
    }

    const value = (key: string, max = 2000) => String(body[key] ?? '').trim().slice(0, max) || null
    const lista = (key: string, maxChars: number) => {
      const items = Array.isArray(body[key])
        ? body[key].map((item: unknown) => String(item ?? '').trim().slice(0, 60)).filter(Boolean).slice(0, 20)
        : []
      const serialized = JSON.stringify(items)
      return serialized.length <= maxChars ? serialized : JSON.stringify(items.slice(0, 5))
    }
    const rating = (key: string) => Number.isInteger(body[key]) && body[key] >= 1 && body[key] <= 5 ? Number(body[key]) : null

    const pa = value('pa', 30)
    const spo2 = value('spo2', 20)
    const fc = value('fc', 20)
    const temperatura = value('temperatura', 20)
    const fr = value('fr', 20)
    const hgt = value('hgt', 20)
    const consciencia = value('consciencia', 30)
    const condicaoGeral = value('condicaoGeral', 30)
    const observacoes = value('observacoes', 4000)
    const lpp = value('lpp', 10)
    const localizacaoLpp = lpp === 'Sim' ? value('localizacaoLpp', 300) : null
    const grauLpp = lpp === 'Sim' ? value('grauLpp', 50) : null
    const lesoes = value('lesoes', 2000)
    const satisfacao = value('satisfacao', 2000)
    const peleJson = lista('pele', 480)
    const curativosJson = lista('curativos', 280)
    const satCom = rating('satisfacaoMonitoramentoComunicacao')
    const satEnf = rating('satisfacaoSuporteEnfermagem')
    const satCuidDia = rating('satisfacaoCuidadoresDia')
    const satCuidNoite = rating('satisfacaoCuidadoresNoite')
    const motivoEdicao = value('motivoEdicao', 200)

    const hasClinicalContent = Boolean(
      pa || spo2 || fc || temperatura || fr || hgt || consciencia || condicaoGeral || observacoes || lesoes || satisfacao || peleJson !== '[]' || curativosJson !== '[]',
    )
    if (!hasClinicalContent) {
      return NextResponse.json(
        { sucesso: false, mensagem: 'Mantenha ao menos um dado clínico preenchido ao salvar a edição.' },
        { status: 400 },
      )
    }

    const changes = [
      summarizeChange('PA', existing.PressaoArterial, pa),
      summarizeChange('SpO2', existing.Spo2, spo2),
      summarizeChange('FC', existing.FrequenciaCardiaca, fc),
      summarizeChange('Temp', existing.Temperatura, temperatura),
      summarizeChange('FR', existing.FrequenciaRespiratoria, fr),
      summarizeChange('HGT', existing.Hgt, hgt),
      summarizeChange('Consciência', existing.Consciencia, consciencia),
      summarizeChange('Condição', existing.CondicaoGeral, condicaoGeral),
      summarizeChange('Pele', existing.Pele || '[]', peleJson),
      summarizeChange('LPP', existing.PossuiLpp, lpp),
      summarizeChange('Local LPP', existing.LocalizacaoLpp, localizacaoLpp),
      summarizeChange('Grau LPP', existing.GrauLpp, grauLpp),
      summarizeChange('Curativos', existing.Curativos || '[]', curativosJson),
      summarizeChange('Lesões', existing.Lesoes, lesoes),
      summarizeChange('Obs', existing.Observacoes, observacoes),
      summarizeChange('Satisfação', existing.Satisfacao, satisfacao),
      summarizeChange('Nota Monit./Com.', existing.SatisfacaoMonitoramentoComunicacao, satCom),
      summarizeChange('Nota Sup. Enf.', existing.SatisfacaoSuporteEnfermagem, satEnf),
      summarizeChange('Nota Cuid. Dia', existing.SatisfacaoCuidadoresDia, satCuidDia),
      summarizeChange('Nota Cuid. Noite', existing.SatisfacaoCuidadoresNoite, satCuidNoite),
    ].filter(Boolean) as string[]

    const editedOtherAuthor = Number(existing.EnfermeiraCodUsu) !== userId
      ? ` (registro original de ${existing.AutorOriginal || `Usuário #${existing.EnfermeiraCodUsu}`})`
      : ''
    const detailParts = [
      `Evolução #${evolucaoId} editada${editedOtherAuthor}`,
      motivoEdicao ? `Motivo: ${motivoEdicao}` : null,
      changes.length ? `Alterações: ${changes.join(' | ')}` : 'Sem alteração nos campos',
    ].filter(Boolean)
    const detailText = detailParts.join(' · ').slice(0, 490)

    const updated = await prisma.$transaction(async tx => {
      const rows = await tx.$queryRaw<any[]>`
        UPDATE AtendimentoClinicoEvolucao
        SET PressaoArterial = ${pa},
            Spo2 = ${spo2},
            FrequenciaCardiaca = ${fc},
            Temperatura = ${temperatura},
            FrequenciaRespiratoria = ${fr},
            Hgt = ${hgt},
            Consciencia = ${consciencia},
            CondicaoGeral = ${condicaoGeral},
            Pele = ${peleJson},
            Observacoes = ${observacoes},
            PossuiLpp = ${lpp},
            LocalizacaoLpp = ${localizacaoLpp},
            GrauLpp = ${grauLpp},
            Curativos = ${curativosJson},
            Lesoes = ${lesoes},
            Satisfacao = ${satisfacao},
            SatisfacaoMonitoramentoComunicacao = ${satCom},
            SatisfacaoSuporteEnfermagem = ${satEnf},
            SatisfacaoCuidadoresDia = ${satCuidDia},
            SatisfacaoCuidadoresNoite = ${satCuidNoite},
            AtualizadoEm = SYSUTCDATETIME(),
            AtualizadoPor = ${userId}
        OUTPUT INSERTED.EvolucaoId, INSERTED.CodCli, INSERTED.AtualizadoEm, INSERTED.AtualizadoPor
        WHERE EvolucaoId = ${evolucaoId} AND CodCli = ${codCli} AND ExcluidoEm IS NULL
      `
      if (!rows.length) return null
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${userId}, N'EVOLUCAO_EDITADA', N'EVOLUCAO', ${String(evolucaoId)}, ${codCli}, ${detailText})
      `
      return rows[0]
    })

    if (!updated) {
      return NextResponse.json({ sucesso: false, mensagem: 'Evolução clínica não encontrada.' }, { status: 404 })
    }

    return NextResponse.json({
      sucesso: true,
      evolucao: updated,
      mensagem: 'Evolução clínica atualizada e registrada na auditoria.',
    })
  } catch (error) {
    console.error('Falha ao editar evolução clínica', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível atualizar a evolução clínica.' }, { status: 500 })
  }
}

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
