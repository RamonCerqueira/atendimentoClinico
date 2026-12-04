import { NextRequest, NextResponse } from 'next/server'
import { isOtavio } from '@/lib/auth'
import { getActiveClinicalAccess } from '@/lib/activeAccessCache'

export function hasPrivilegedAccess(request: NextRequest) {
  const role = String(request.headers.get('x-user-role') || '').trim().toUpperCase()
  const profile = String(request.headers.get('x-user-perfil') || '').trim()
  return profile === '3' || role === 'ADMIN' || role === 'ADM' || isOtavioRequest(request)
}

export function isOtavioRequest(request: NextRequest) {
  return isOtavio({
    id: Number(request.headers.get('x-user-id')),
  })
}

export function requireClinicalAccess(request: NextRequest, message = 'Acesso restrito à equipe clínica') {
  if (hasPrivilegedAccess(request)) return null
  if (request.headers.get('x-user-atendimento-clinico') === 'true') return null
  return NextResponse.json({ sucesso: false, mensagem: message }, { status: 403 })
}

export async function requireActiveClinicalAccess(request: NextRequest, message = 'Acesso revogado ou indisponível. Faça login novamente.') {
  const denied = requireClinicalAccess(request)
  if (denied) return denied
  const userId = Number(request.headers.get('x-user-id'))
  if (!Number.isInteger(userId) || userId < 1) {
    return NextResponse.json({ sucesso: false, mensagem: 'Sessão inválida.' }, { status: 401 })
  }
  const snapshot = await getActiveClinicalAccess(userId)
  if (!snapshot.active) {
    return NextResponse.json({ sucesso: false, mensagem: message }, { status: 403 })
  }
  return null
}

export async function requireDeletePermission(request: NextRequest) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied
  if (isOtavioRequest(request)) return null
  const userId = Number(request.headers.get('x-user-id'))
  const snapshot = await getActiveClinicalAccess(userId, true)
  if (snapshot.podeExcluir) return null
  return NextResponse.json(
    { sucesso: false, mensagem: 'Apenas Otávio ou profissionais liberados por ele podem excluir registros clínicos.' },
    { status: 403 },
  )
}
