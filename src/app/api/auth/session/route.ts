import { NextRequest, NextResponse } from 'next/server'
import { getClinicalActor, isOtavio, sessionCookieOptions } from '@/lib/auth'
import { getActiveClinicalAccess } from '@/lib/activeAccessCache'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest) {
  const user = await getClinicalActor(request)
  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 401, headers: { 'Cache-Control': 'no-store, max-age=0' } })
  }
  const otavioUser = isOtavio(user)
  try {
    const snapshot = await getActiveClinicalAccess(user.id, true)
    if (!snapshot.active) {
      const revoked = NextResponse.json(
        { authenticated: false, mensagem: 'Seu acesso clínico foi desativado. Procure a administração.' },
        { status: 401, headers: { 'Cache-Control': 'no-store, max-age=0' } },
      )
      revoked.cookies.set('clinical_session', '', sessionCookieOptions(request, 0))
      return revoked
    }
    return NextResponse.json(
      {
        authenticated: true,
        user: {
          ...user,
          perfil: snapshot.perfil || user.perfil,
          role: snapshot.privileged ? 'ADMIN' : 'SUPERVISOR',
          atendimentoClinico: snapshot.atendimentoClinico,
          isOtavio: otavioUser,
          podeExcluir: snapshot.podeExcluir,
        },
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    )
  } catch {
    return NextResponse.json(
      { authenticated: true, user: { ...user, isOtavio: otavioUser, podeExcluir: otavioUser || Boolean(user.podeExcluir) } },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    )
  }
}

export async function DELETE(request: NextRequest) {
  const response = NextResponse.json({ sucesso: true })
  response.cookies.set('clinical_session', '', sessionCookieOptions(request, 0))
  return response
}
