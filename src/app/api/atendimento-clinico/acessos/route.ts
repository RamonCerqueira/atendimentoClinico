import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@/generated/client'
import { isOtavio } from '@/lib/auth'
import { invalidateClinicalAccessCache } from '@/lib/activeAccessCache'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { hasPrivilegedAccess, isOtavioRequest, requireClinicalAccess } from '@/lib/profileAccess'

export const dynamic = 'force-dynamic'
export const revalidate = 0

function clean(value: unknown, max = 100) {
  return String(value ?? '').trim().slice(0, max)
}

export async function GET(request: NextRequest) {
  const denied = requireClinicalAccess(request)
  if (denied) return denied
  if (!hasPrivilegedAccess(request)) {
    return NextResponse.json({ sucesso: false, mensagem: 'Gestão de acessos disponível apenas para a administração.' }, { status: 403 })
  }

  try {
    await ensureAtendimentoClinicoTables()
    const params = request.nextUrl.searchParams
    const rawSegment = clean(params.get('segmento') || '10', 20).toLowerCase()
    const search = clean(params.get('busca') || '', 100)
    const like = `%${search.replace(/[\[%_]/g, value => `[${value}]`)}%`
    const numeric = Number(search.replace(/^#/, ''))
    const byCode = Number.isInteger(numeric) && numeric > 0
    const segmentId = rawSegment === 'todos' ? null : Number(rawSegment)
    const validSegment = segmentId !== null && Number.isInteger(segmentId) && segmentId >= 0 ? segmentId : null

    const segmentos = await prisma.$queryRaw<Array<{ CodSeg: number; Segmento: string | null }>>`
      SELECT CodSeg, Segmento
      FROM Segmento
      WHERE Segmento IS NOT NULL AND LTRIM(RTRIM(Segmento)) <> ''
      ORDER BY CASE WHEN CodSeg = 10 THEN 0 WHEN UPPER(Segmento) LIKE N'%ENFERM%' THEN 1 ELSE 2 END, Segmento
    `

    const usuariosRaw = await prisma.$queryRaw<Array<{
      CodUsu: number; Usuario: string | null; EMail: string | null; Perfil: string | null
      Op106: string | null; AtendimentoClinico: boolean | null; AtendimentoClinicoExcluir: boolean | null
      TemSenha: number; CodCliVinculado: number | null; NomeCompleto: string | null; Coren: string | null; CategoriaProfissional: string | null
    }>>`
      SELECT s.CodUsu, s.Usuario, s.EMail, s.Perfil, s.Op106, s.AtendimentoClinico, s.AtendimentoClinicoExcluir,
        CASE WHEN LEN(LTRIM(RTRIM(ISNULL(s.Senha, '')))) > 0 THEN 1 ELSE 0 END AS TemSenha,
        v.CodCli AS CodCliVinculado, v.NomeCompleto, v.Coren, v.CategoriaProfissional
      FROM dbo.Senha s
      LEFT JOIN AtendimentoClinicoAcessoVinculo v ON v.CodUsu = s.CodUsu
      ORDER BY CASE WHEN (UPPER(LTRIM(RTRIM(ISNULL(s.Op106, '')))) = 'X' OR s.AtendimentoClinico = 1) THEN 0 ELSE 1 END,
        COALESCE(s.Usuario, '')
    `

    const profFilters: Prisma.Sql[] = [
      Prisma.sql`(c.Situacao IS NULL OR LTRIM(RTRIM(c.Situacao)) IN (N'', N'A'))`,
      Prisma.sql`c.InativoDesde IS NULL`,
    ]
    if (validSegment !== null) {
      profFilters.push(Prisma.sql`c.CodSeg = ${validSegment}`)
    }
    if (search) {
      profFilters.push(Prisma.sql`(
        c.Cliente LIKE ${like} OR c.Razao LIKE ${like} OR c.CPF LIKE ${like}
        OR c.EMail LIKE ${like} OR c.Bairro LIKE ${like}
        OR (${byCode ? 1 : 0} = 1 AND c.CodCli = ${byCode ? numeric : 0})
      )`)
    }
    const whereProf = Prisma.sql`WHERE ${Prisma.join(profFilters, ' AND ')}`

    const profissionaisRaw = await prisma.$queryRaw<Array<{
      CodCli: number; Nome: string | null; CPF: string | null; EMail: string | null
      Telefone: string | null; Bairro: string | null; CodSeg: number | null; Segmento: string | null
      CodUsu: number | null; Usuario: string | null; EmailAcesso: string | null; Perfil: string | null
      Op106: string | null; AtendimentoClinico: boolean | null; AtendimentoClinicoExcluir: boolean | null; TemSenha: number | null
      NomeCompleto: string | null; Coren: string | null; CategoriaProfissional: string | null
    }>>(Prisma.sql`
      SELECT TOP 60
        c.CodCli,
        COALESCE(NULLIF(LTRIM(RTRIM(c.Cliente)), ''), c.Razao) AS Nome,
        COALESCE(c.CPF, c.CGC) AS CPF,
        c.EMail,
        COALESCE(NULLIF(LTRIM(RTRIM(c.Tel2)), ''), c.Tel) AS Telefone,
        c.Bairro,
        c.CodSeg,
        seg.Segmento,
        u.CodUsu,
        u.Usuario,
        u.EMail AS EmailAcesso,
        u.Perfil,
        u.Op106,
        u.AtendimentoClinico,
        u.AtendimentoClinicoExcluir,
        u.TemSenha,
        u.NomeCompleto,
        u.Coren,
        u.CategoriaProfissional
      FROM CLIENTEs c
      LEFT JOIN Segmento seg ON seg.CodSeg = c.CodSeg
      OUTER APPLY (
        SELECT TOP 1 s.CodUsu, s.Usuario, s.EMail, s.Perfil, s.Op106, s.AtendimentoClinico, s.AtendimentoClinicoExcluir,
          CASE WHEN LEN(LTRIM(RTRIM(ISNULL(s.Senha, '')))) > 0 THEN 1 ELSE 0 END AS TemSenha,
          v.NomeCompleto, v.Coren, v.CategoriaProfissional
        FROM dbo.Senha s
        LEFT JOIN AtendimentoClinicoAcessoVinculo v ON v.CodUsu = s.CodUsu
        WHERE v.CodCli = c.CodCli
          OR (ISNULL(LTRIM(RTRIM(c.EMail)), '') <> '' AND LOWER(LTRIM(RTRIM(ISNULL(s.EMail, '')))) = LOWER(LTRIM(RTRIM(c.EMail))))
        ORDER BY CASE WHEN v.CodCli = c.CodCli THEN 0 ELSE 1 END, s.CodUsu ASC
      ) u
      ${whereProf}
      ORDER BY
        CASE WHEN (UPPER(LTRIM(RTRIM(ISNULL(u.Op106, '')))) = 'X' OR u.AtendimentoClinico = 1) THEN 0 WHEN u.CodUsu IS NOT NULL THEN 1 ELSE 2 END,
        CASE WHEN c.CodSeg = 10 THEN 0 ELSE 1 END,
        COALESCE(NULLIF(LTRIM(RTRIM(c.Cliente)), ''), c.Razao)
    `)

    const countEnfRows = await prisma.$queryRaw<Array<{ Total: number }>>`
      SELECT COUNT(*) AS Total
      FROM CLIENTEs
      WHERE CodSeg = 10
        AND (Situacao IS NULL OR LTRIM(RTRIM(Situacao)) IN (N'', N'A'))
        AND InativoDesde IS NULL
    `

    const usuarios = usuariosRaw.map(u => {
      const habilitada = clean(u.Op106, 5).toUpperCase() === 'X' || u.AtendimentoClinico === true
      const usuarioNome = clean(u.Usuario, 40) || `Usuário ${u.CodUsu}`
      const email = clean(u.EMail, 80) || null
      const master = isOtavio({ id: Number(u.CodUsu), nome: usuarioNome, email: email || '' })
      return {
        codUsu: Number(u.CodUsu),
        usuario: usuarioNome,
        email,
        perfil: clean(u.Perfil, 20) || null,
        op106: clean(u.Op106, 5).toUpperCase() === 'X' ? 'X' : null,
        habilitada,
        podeExcluir: master || u.AtendimentoClinicoExcluir === true,
        isOtavio: master,
        temSenha: Number(u.TemSenha) === 1,
        codCli: u.CodCliVinculado ? Number(u.CodCliVinculado) : null,
        nomeCompleto: clean(u.NomeCompleto, 120) || null,
        coren: clean(u.Coren, 40) || null,
        categoriaProfissional: clean(u.CategoriaProfissional, 60) || null,
      }
    })

    const profissionais = profissionaisRaw.map(p => {
      const habilitada = clean(p.Op106, 5).toUpperCase() === 'X' || p.AtendimentoClinico === true
      const usuarioNome = clean(p.Usuario, 40) || null
      const emailAcesso = clean(p.EmailAcesso, 80) || null
      const master = p.CodUsu != null && isOtavio({ id: Number(p.CodUsu), nome: usuarioNome || '', email: emailAcesso || '' })
      return {
        codCli: Number(p.CodCli),
        nome: clean(p.Nome, 120) || `Profissional #${p.CodCli}`,
        cpf: clean(p.CPF, 30) || null,
        email: clean(p.EMail, 80) || null,
        telefone: clean(p.Telefone, 40) || null,
        bairro: clean(p.Bairro, 80) || null,
        codSeg: p.CodSeg == null ? null : Number(p.CodSeg),
        segmento: clean(p.Segmento, 60) || 'Sem segmento',
        codUsu: p.CodUsu == null ? null : Number(p.CodUsu),
        usuario: usuarioNome,
        emailAcesso,
        perfil: clean(p.Perfil, 20) || null,
        habilitada,
        podeExcluir: master || p.AtendimentoClinicoExcluir === true,
        isOtavio: master,
        temSenha: Number(p.TemSenha) === 1,
        nomeCompleto: clean(p.NomeCompleto, 120) || clean(p.Nome, 120) || null,
        coren: clean(p.Coren, 40) || null,
        categoriaProfissional: clean(p.CategoriaProfissional, 60) || null,
      }
    })

    return NextResponse.json({
      sucesso: true,
      campoOp: 'Op106',
      podeGerenciarExclusao: isOtavioRequest(request),
      segmentos: segmentos.map(s => ({ id: Number(s.CodSeg), nome: clean(s.Segmento, 60) })),
      resumo: {
        habilitadas: usuarios.filter(u => u.habilitada).length,
        totalEnfermagem: Number(countEnfRows[0]?.Total || 0),
        totalUsuariosSenha: usuarios.length,
      },
      profissionais,
      usuarios,
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao carregar gestão de acessos', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar os acessos.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const denied = requireClinicalAccess(request)
  if (denied) return denied
  if (!hasPrivilegedAccess(request)) {
    return NextResponse.json({ sucesso: false, mensagem: 'Gestão de acessos disponível apenas para a administração.' }, { status: 403 })
  }

  try {
    await ensureAtendimentoClinicoTables()
    const actorId = Number(request.headers.get('x-user-id'))
    const actorIsOtavio = isOtavioRequest(request)
    const body = await request.json()
    const codUsuInput = body.codUsu != null && body.codUsu !== '' ? Number(body.codUsu) : null
    const codCliInput = body.codCli != null && body.codCli !== '' ? Number(body.codCli) : null
    const hasHabilitadaChange = typeof body.habilitada === 'boolean'
    const habilitada = hasHabilitadaChange ? Boolean(body.habilitada) : true
    const hasDeleteChange = typeof body.podeExcluir === 'boolean'
    const podeExcluirInput = hasDeleteChange ? Boolean(body.podeExcluir) : false
    const rawPassword = clean(body.senha || '', 10)
    const hasPasswordChange = rawPassword.length > 0
    const hasProfileMetaChange = body.nomeCompleto !== undefined || body.coren !== undefined || body.categoriaProfissional !== undefined
    const nomeCompletoInput = body.nomeCompleto !== undefined ? (clean(body.nomeCompleto, 120) || null) : undefined
    const corenInput = body.coren !== undefined ? (clean(body.coren, 40).toUpperCase() || null) : undefined
    const categoriaInput = body.categoriaProfissional !== undefined ? (clean(body.categoriaProfissional, 60) || null) : undefined

    if (hasDeleteChange && !actorIsOtavio) {
      return NextResponse.json({ sucesso: false, mensagem: 'Apenas Otávio pode liberar ou revogar a permissão de exclusão de registros.' }, { status: 403 })
    }

    if (hasPasswordChange && !/^\d{4}$/.test(rawPassword)) {
      return NextResponse.json({ sucesso: false, mensagem: 'A senha deve conter exatamente 4 dígitos numéricos (ex.: 1234).' }, { status: 400 })
    }

    const opValue = habilitada ? 'X' : null
    const bitValue = habilitada ? 1 : 0
    const deleteBitValue = actorIsOtavio && podeExcluirInput ? 1 : 0

    // Fluxo 1: Atualizar usuário já existente na tabela Senha (preservando Perfil original!)
    if (codUsuInput !== null && Number.isInteger(codUsuInput) && codUsuInput > 0) {
      const existing = await prisma.$queryRaw<Array<{ CodUsu: number; Usuario: string | null; EMail: string | null; Perfil: string | null; Op106: string | null; AtendimentoClinico: boolean | null; AtendimentoClinicoExcluir: boolean | null }>>`
        SELECT TOP 1 CodUsu, Usuario, EMail, Perfil, Op106, AtendimentoClinico, AtendimentoClinicoExcluir FROM dbo.Senha WHERE CodUsu = ${codUsuInput}
      `
      if (!existing.length) {
        return NextResponse.json({ sucesso: false, mensagem: 'Usuário não encontrado na tabela Senha.' }, { status: 404 })
      }
      const targetRow = existing[0]!
      const targetIsOtavio = isOtavio({ id: Number(targetRow.CodUsu), nome: clean(targetRow.Usuario, 40), email: clean(targetRow.EMail, 80) })
      const finalHabilitada = hasHabilitadaChange
        ? habilitada
        : (clean(targetRow.Op106, 5).toUpperCase() === 'X' || targetRow.AtendimentoClinico === true)
      const finalOpValue = finalHabilitada ? 'X' : null
      const finalBitValue = finalHabilitada ? 1 : 0
      const finalDeleteBit = targetIsOtavio
        ? 1
        : hasDeleteChange && actorIsOtavio
          ? deleteBitValue
          : (targetRow.AtendimentoClinicoExcluir === true ? 1 : 0)

      await prisma.$transaction(async tx => {
        if (hasPasswordChange) {
          await tx.$executeRaw`
            UPDATE dbo.Senha
            SET Op106 = ${finalOpValue}, AtendimentoClinico = ${finalBitValue}, AtendimentoClinicoExcluir = ${finalDeleteBit}, Senha = ${rawPassword}
            WHERE CodUsu = ${codUsuInput}
          `
        } else {
          await tx.$executeRaw`
            UPDATE dbo.Senha
            SET Op106 = ${finalOpValue}, AtendimentoClinico = ${finalBitValue}, AtendimentoClinicoExcluir = ${finalDeleteBit}
            WHERE CodUsu = ${codUsuInput}
          `
        }

        if ((codCliInput !== null && Number.isInteger(codCliInput) && codCliInput > 0) || hasProfileMetaChange) {
          const safeCodCli = codCliInput !== null && Number.isInteger(codCliInput) && codCliInput > 0 ? codCliInput : 0
          await tx.$executeRaw`
            IF EXISTS (SELECT 1 FROM AtendimentoClinicoAcessoVinculo WHERE CodUsu = ${codUsuInput})
              UPDATE AtendimentoClinicoAcessoVinculo
              SET CodCli = CASE WHEN ${safeCodCli} > 0 THEN ${safeCodCli} ELSE CodCli END,
                  NomeCompleto = CASE WHEN ${nomeCompletoInput !== undefined ? 1 : 0} = 1 THEN ${nomeCompletoInput ?? null} ELSE NomeCompleto END,
                  Coren = CASE WHEN ${corenInput !== undefined ? 1 : 0} = 1 THEN ${corenInput ?? null} ELSE Coren END,
                  CategoriaProfissional = CASE WHEN ${categoriaInput !== undefined ? 1 : 0} = 1 THEN ${categoriaInput ?? null} ELSE CategoriaProfissional END,
                  AtualizadoEm = SYSUTCDATETIME()
              WHERE CodUsu = ${codUsuInput}
            ELSE
              INSERT INTO AtendimentoClinicoAcessoVinculo (CodUsu, CodCli, NomeCompleto, Coren, CategoriaProfissional)
              VALUES (${codUsuInput}, ${safeCodCli}, ${nomeCompletoInput ?? null}, ${corenInput ?? null}, ${categoriaInput ?? null})
          `
        }

        const parts = [
          hasHabilitadaChange ? `${finalHabilitada ? 'Visitas Ativo' : 'Visitas Inativo'} (Op106)` : null,
          hasDeleteChange ? `Exclusão ${finalDeleteBit === 1 ? 'Ativa' : 'Inativa'}` : null,
          hasPasswordChange ? 'senha de 4 dígitos redefinida' : null,
        ].filter(Boolean)
        const detalhes = parts.length ? parts.join(' · ') : 'Configuração de acesso atualizada'
        await tx.$executeRaw`
          INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
          VALUES (${actorId}, ${finalHabilitada ? 'ACESSO_HABILITADO' : 'ACESSO_REVOGADO'}, N'ACESSO', ${String(codUsuInput)}, ${codCliInput}, ${detalhes})
        `
      })
      invalidateClinicalAccessCache(codUsuInput)

      return NextResponse.json({
        sucesso: true,
        codUsu: codUsuInput,
        habilitada: finalHabilitada,
        podeExcluir: finalDeleteBit === 1,
        mensagem: hasDeleteChange && !hasHabilitadaChange
          ? (finalDeleteBit === 1 ? 'Permissão de exclusão ativada para este usuário.' : 'Permissão de exclusão desativada para este usuário.')
          : finalHabilitada
            ? `Acesso clínico ativo (Op106 = X)${hasPasswordChange ? ' com nova senha de 4 dígitos.' : ', mantendo o perfil e a senha originais.'}`
            : 'Acesso clínico inativado para este usuário.',
      })
    }

    // Fluxo 2: Criar novo usuário na tabela Senha a partir de CLIENTEs
    if (codCliInput === null || !Number.isInteger(codCliInput) || codCliInput < 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Selecione um usuário ou uma profissional válida.' }, { status: 400 })
    }

    const usuario = clean(body.usuario, 20).toUpperCase()
    const email = clean(body.email, 40).toLowerCase() || null
    if (usuario.length < 2) {
      return NextResponse.json({ sucesso: false, mensagem: 'Informe um nome de usuário entre 2 e 20 caracteres.' }, { status: 400 })
    }
    if (!/^\d{4}$/.test(rawPassword)) {
      return NextResponse.json({ sucesso: false, mensagem: 'Para criar um novo acesso, defina uma senha numérica de 4 dígitos.' }, { status: 400 })
    }

    const clientRows = await prisma.$queryRaw<Array<{ CodCli: number }>>`
      SELECT TOP 1 CodCli FROM CLIENTEs WHERE CodCli = ${codCliInput}
    `
    if (!clientRows.length) {
      return NextResponse.json({ sucesso: false, mensagem: 'Profissional não encontrada em CLIENTEs.' }, { status: 404 })
    }

    const result = await prisma.$transaction(async tx => {
      const dupUser = await tx.$queryRaw<Array<{ CodUsu: number }>>`
        SELECT TOP 1 CodUsu FROM dbo.Senha WITH (UPDLOCK, HOLDLOCK)
        WHERE LOWER(LTRIM(RTRIM(ISNULL(Usuario, '')))) = LOWER(${usuario})
      `
      if (dupUser.length) {
        return { error: `Já existe um usuário "${usuario}" cadastrado na tabela Senha. Use outro nome de usuário ou edite o usuário existente.` }
      }
      if (email) {
        const dupEmail = await tx.$queryRaw<Array<{ CodUsu: number }>>`
          SELECT TOP 1 CodUsu FROM dbo.Senha WITH (UPDLOCK, HOLDLOCK)
          WHERE LOWER(LTRIM(RTRIM(ISNULL(EMail, '')))) = LOWER(${email})
        `
        if (dupEmail.length) {
          return { error: `O e-mail "${email}" já está vinculado a outro usuário na tabela Senha.` }
        }
      }

      const maxRows = await tx.$queryRaw<Array<{ NextId: number }>>`
        SELECT COALESCE(MAX(CodUsu), 0) + 1 AS NextId FROM dbo.Senha WITH (UPDLOCK, HOLDLOCK)
      `
      const nextCodUsu = Number(maxRows[0]?.NextId || 1)

      await tx.$executeRaw`
        INSERT INTO dbo.Senha (CodUsu, Usuario, Senha, EMail, Perfil, Op106, AtendimentoClinico, AtendimentoClinicoExcluir, Data)
        VALUES (${nextCodUsu}, ${usuario}, ${rawPassword}, ${email}, '6', ${opValue}, ${bitValue}, ${deleteBitValue}, GETDATE())
      `
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAcessoVinculo (CodUsu, CodCli, NomeCompleto, Coren, CategoriaProfissional)
        VALUES (${nextCodUsu}, ${codCliInput}, ${nomeCompletoInput ?? null}, ${corenInput ?? null}, ${categoriaInput ?? null})
      `
      await tx.$executeRaw`
        INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
        VALUES (${actorId}, N'ACESSO_CRIADO', N'ACESSO', ${String(nextCodUsu)}, ${codCliInput}, ${`Usuário ${usuario} criado · Visitas ${habilitada ? 'Ativo' : 'Inativo'}${deleteBitValue === 1 ? ' · Exclusão Ativa' : ''}`})
      `
      return { codUsu: nextCodUsu }
    }, { isolationLevel: 'Serializable' })

    if ('error' in result) {
      return NextResponse.json({ sucesso: false, mensagem: result.error }, { status: 409 })
    }

    return NextResponse.json({
      sucesso: true,
      codUsu: result.codUsu,
      habilitada,
      mensagem: `Acesso criado para ${usuario} (Op106 = X) e sincronizado em todos os módulos.`,
    }, { status: 201 })
  } catch (error) {
    console.error('Falha ao salvar acesso clínico', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível salvar as configurações de acesso.' }, { status: 500 })
  }
}
