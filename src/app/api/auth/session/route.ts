import { NextRequest, NextResponse } from 'next/server'
import { getClinicalActor, isOtavio, sessionCookieOptions } from '@/lib/auth'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest) {
  const user = await getClinicalActor(request)
  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 401, headers: { 'Cache-Control': 'no-store, max-age=0' } })
  }
  const otavioUser = isOtavio(user)
  let podeExcluir = otavioUser
  if (!otavioUser) {
    try {
      await ensureAtendimentoClinicoTables()
      const rows = await prisma.$queryRaw<Array<{ AtendimentoClinicoExcluir: boolean | null }>>`
        SELECT TOP 1 AtendimentoClinicoExcluir FROM dbo.Senha WHERE CodUsu = ${user.id}
      `
      podeExcluir = rows[0]?.AtendimentoClinicoExcluir === true
    } catch {
      podeExcluir = Boolean(user.podeExcluir)
    }
  }
  return NextResponse.json(
    { authenticated: true, user: { ...user, isOtavio: otavioUser, podeExcluir } },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } },
  )
}

export async function DELETE(request: NextRequest) {
  const response = NextResponse.json({ sucesso: true })
  response.cookies.set('clinical_session', '', sessionCookieOptions(request, 0))
  return response
}
