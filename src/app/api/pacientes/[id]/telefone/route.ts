import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { requireClinicalAccess } from '@/lib/profileAccess'
import { formatPhoneDisplay, formatPhoneForClientesDb, normalizeBrazilWhatsApp } from '@/lib/whatsappInvite'

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = requireClinicalAccess(request)
  if (denied) return denied

  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    const userId = Number(request.headers.get('x-user-id'))
    if (!Number.isInteger(codCli) || codCli < 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Cadastro inválido.' }, { status: 400 })
    }

    const body = await request.json()
    const rawPhone = String(body.telefone || '').trim()
    const formattedDb = formatPhoneForClientesDb(rawPhone)
    const waPhone = normalizeBrazilWhatsApp(rawPhone)
    if (!formattedDb || !waPhone) {
      return NextResponse.json(
        { sucesso: false, mensagem: 'Informe um telefone válido com DDD (10 ou 11 dígitos, ex.: 71 99999-9999).' },
        { status: 400 },
      )
    }

    const existing = await prisma.$queryRaw<Array<{ CodCli: number; Cliente: string | null }>>`
      SELECT TOP 1 CodCli, Cliente FROM CLIENTEs WHERE CodCli = ${codCli}
    `
    if (!existing.length) {
      return NextResponse.json({ sucesso: false, mensagem: 'Cadastro não encontrado em CLIENTEs.' }, { status: 404 })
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
