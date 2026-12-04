import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createClinicalToken, isOtavio, sessionCookieOptions } from '@/lib/auth'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { prisma } from '@/lib/prisma'
import { checkRateLimit, getClientIp, recordRateLimitHit, resetRateLimit } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const LOGIN_WINDOW_MS = 15 * 60 * 1000
const MAX_LOGIN_FAILURES_PER_ACCOUNT = 8
const MAX_LOGIN_FAILURES_PER_IP = 25

function clean(value: unknown) {
  return String(value ?? '').trim()
}

function safeEqual(a: string, b: string) {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

async function logAuthEvent(codUsu: number, acao: string, detalhes: string) {
  try {
    await prisma.$executeRaw`
      INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, Detalhes)
      VALUES (${codUsu}, ${acao}, N'AUTENTICACAO', ${String(codUsu)}, ${detalhes.slice(0, 480)})
    `
  } catch {
    // Non-blocking audit write
  }
}

export async function POST(request: NextRequest) {
  try {
    let body: Record<string, unknown>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ sucesso: false, mensagem: 'Requisição inválida.' }, { status: 400 })
    }

    const login = clean(body.email)
    const password = clean(body.password)
    if (!login || !password) return NextResponse.json({ sucesso: false, mensagem: 'Usuário e senha são obrigatórios' }, { status: 400 })

    const ip = getClientIp(request)
    const ipKey = `login:ip:${ip}`
    const accountKey = `login:acct:${ip}:${login.toLowerCase()}`
    const ipLimit = checkRateLimit(ipKey, MAX_LOGIN_FAILURES_PER_IP, LOGIN_WINDOW_MS)
    const accountLimit = checkRateLimit(accountKey, MAX_LOGIN_FAILURES_PER_ACCOUNT, LOGIN_WINDOW_MS)
    if (!ipLimit.allowed || !accountLimit.allowed) {
      const retryAfter = Math.max(ipLimit.retryAfterSeconds, accountLimit.retryAfterSeconds)
      return NextResponse.json(
        { sucesso: false, mensagem: `Muitas tentativas inválidas. Aguarde ${Math.ceil(retryAfter / 60)} min para tentar novamente.` },
        { status: 429, headers: { 'Retry-After': String(retryAfter) } },
      )
    }

    await ensureAtendimentoClinicoTables()
    const users = await prisma.$queryRaw<Array<{
      CodUsu: number; Usuario: string | null; EMail: string | null; Senha: string | null;
      Perfil: string | null; AtendimentoClinico: boolean | null; AtendimentoClinicoExcluir: boolean | null; Op106: string | null; Equipe: string | null;
    }>>`
      SELECT TOP 1 CodUsu, Usuario, EMail, Senha, Perfil, AtendimentoClinico, AtendimentoClinicoExcluir, Op106, Equipe
      FROM Senha
      WHERE LOWER(LTRIM(RTRIM(ISNULL(Usuario, '')))) = LOWER(${login})
        OR LOWER(LTRIM(RTRIM(ISNULL(EMail, '')))) = LOWER(${login})
      ORDER BY CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(EMail, '')))) = LOWER(${login}) THEN 0 ELSE 1 END
    `
    const row = users[0]
    const storedPassword = clean(row?.Senha)
    const passwordMatches = Boolean(row && storedPassword.length > 0 && safeEqual(storedPassword, password))
    if (!row || !passwordMatches) {
      recordRateLimitHit(ipKey, LOGIN_WINDOW_MS)
      recordRateLimitHit(accountKey, LOGIN_WINDOW_MS)
      await logAuthEvent(row ? Number(row.CodUsu) : 0, 'LOGIN_FALHA', `Tentativa inválida para "${login.slice(0, 60)}" (IP ${ip})`)
      return NextResponse.json({ sucesso: false, mensagem: 'Credenciais inválidas' }, { status: 401 })
    }

    const perfil = clean(row.Perfil)
    const nome = clean(row.Usuario) || `Usuário ${row.CodUsu}`
    const email = clean(row.EMail) || `${nome}@sistema.local`
    const enabledClinical = row.AtendimentoClinico === true || clean(row.Op106).toUpperCase() === 'X'
    const otavioUser = isOtavio({ id: row.CodUsu, nome, email })
    const elevated = perfil === '3' || otavioUser
    if (!elevated && !enabledClinical) {
      await logAuthEvent(Number(row.CodUsu), 'LOGIN_NEGADO', `Usuário sem habilitação clínica (IP ${ip})`)
      return NextResponse.json({ sucesso: false, mensagem: 'Acesso disponível para enfermagem habilitada e administração.' }, { status: 403 })
    }

    resetRateLimit(accountKey)
    const actor = {
      id: Number(row.CodUsu), nome, email, perfil,
      role: elevated ? 'ADMIN' : 'SUPERVISOR',
      atendimentoClinico: enabledClinical,
      podeExcluir: otavioUser || row.AtendimentoClinicoExcluir === true,
      isOtavio: otavioUser,
      equipe: clean(row.Equipe) || null,
    }
    const token = await createClinicalToken(actor)
    await logAuthEvent(actor.id, 'LOGIN_SUCESSO', `Acesso autenticado (${actor.role}, IP ${ip})`)
    const response = NextResponse.json({ sucesso: true, user: actor })
    response.cookies.set('clinical_session', token, sessionCookieOptions(request, 8 * 60 * 60))
    return response
  } catch (error) {
    console.error('Falha de autenticação no backend clínico', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível autenticar no banco de dados do SoftCare.' }, { status: 500 })
  }
}
