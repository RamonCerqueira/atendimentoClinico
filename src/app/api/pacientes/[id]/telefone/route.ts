import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { requireActiveClinicalAccess } from '@/lib/profileAccess'
import { formatPhoneDisplay, formatPhoneForClientesDb, normalizeBrazilWhatsApp } from '@/lib/whatsappInvite'

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied

  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    const userId = Number(request.headers.get('x-user-id'))
    if (!Number.isInteger(codCli) || codCli < 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Cadastro inválido.' }, { status: 400 })
    }

    let body: Record<string, unknown>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ sucesso: false, mensagem: 'Requisição inválida.' }, { status: 400 })
    }
    const rawPhone = String(body.telefone || '').trim()
    const formattedDb = formatPhoneForClientesDb(rawPhone)
    const waPhone = normalizeBrazilWhatsApp(rawPhone)
    if (!formattedDb || !waPhone) {
      return NextResponse.json(
        { sucesso: false, mensagem: 'Informe um telefone válido com DDD (10 ou 11 dígitos, ex.: 71 99999-9999).' },
        { status: 400 },
      )
    }

    // Anti-IDOR: permite atualizar apenas cadastros vinculados à rotina clínica
    // (paciente com escala/visita clínica ou responsável CodCli1 de paciente clínico)
    const eligible = await prisma.$queryRaw<Array<{ CodCli: number; Cliente: string | null }>>`
      SELECT TOP 1 c.CodCli, c.Cliente
      FROM CLIENTEs c
      WHERE c.CodCli = ${codCli}
        AND (
          EXISTS (SELECT 1 FROM Servico s WHERE s.CodCli = c.CodCli OR (c.CodCli1 IS NOT NULL AND c.CodCli1 > 0 AND s.CodCli1 = c.CodCli1))
          OR EXISTS (SELECT 1 FROM AtendimentoClinicoVisita v WHERE v.CodCli = c.CodCli)
          OR EXISTS (
            SELECT 1 FROM CLIENTEs p
            WHERE p.CodCli1 = c.CodCli
              AND (
                EXISTS (SELECT 1 FROM Servico s2 WHERE s2.CodCli = p.CodCli OR s2.CodCli1 = c.CodCli)
                OR EXISTS (SELECT 1 FROM AtendimentoClinicoVisita v2 WHERE v2.CodCli = p.CodCli)
              )
          )
        )
    `
    if (!eligible.length) {
      return NextResponse.json(
        { sucesso: false, mensagem: 'Cadastro não encontrado ou não vinculado a paciente do atendimento clínico.' },
        { status: 404 },
      )
    }

    await prisma.$transaction(async tx => {
      await tx.$executeRaw`
        UPDATE CLIENTEs
        SET Tel2 = ${formattedDb}
        WHERE CodCli = ${codCli}
      `
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${userId}, N'TELEFONE_ATUALIZADO', N'CLIENTE', ${String(codCli)}, ${codCli}, ${`WhatsApp atualizado para ${formattedDb}`})
      `
    })

    return NextResponse.json({
      sucesso: true,
      codCli,
      telefoneBanco: formattedDb,
      telefoneWhatsApp: waPhone,
      telefoneExibicao: formatPhoneDisplay(waPhone),
      mensagem: 'Telefone atualizado com sucesso no cadastro.',
    })
  } catch (error) {
    console.error('Falha ao atualizar telefone do cadastro', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível salvar o telefone no cadastro.' }, { status: 500 })
  }
}
