import { NextRequest, NextResponse } from 'next/server'
import { hasPrivilegedAccess, requireActiveClinicalAccess } from '@/lib/profileAccess'
import {
  DEFAULT_CLINICAL_SETTINGS,
  getClinicalSettingsWithMeta,
  saveClinicalSettings,
} from '@/lib/clinicalSettings'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied

  try {
    const { settings, updatedAt, updatedByName } = await getClinicalSettingsWithMeta()
    return NextResponse.json(
      {
        sucesso: true,
        configuracoes: settings,
        padroes: DEFAULT_CLINICAL_SETTINGS,
        meta: {
          atualizadoEm: updatedAt,
          atualizadoPor: updatedByName,
        },
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    )
  } catch (error) {
    console.error('Falha ao carregar configurações clínicas', error)
    return NextResponse.json(
      { sucesso: false, mensagem: 'Não foi possível carregar as configurações do sistema.' },
      { status: 500 },
    )
  }
}

export async function PUT(request: NextRequest) {
  const denied = await requireActiveClinicalAccess(request)
  if (denied) return denied

  if (!hasPrivilegedAccess(request)) {
    return NextResponse.json(
      { sucesso: false, mensagem: 'Apenas administradores podem alterar as configurações do sistema.' },
      { status: 403 },
    )
  }

  try {
    let body: Record<string, unknown>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ sucesso: false, mensagem: 'Dados de configuração inválidos.' }, { status: 400 })
    }

    const userId = Number(request.headers.get('x-user-id'))
    const payload = (body.configuracoes && typeof body.configuracoes === 'object'
      ? body.configuracoes
      : body) as Record<string, unknown>

    const result = await saveClinicalSettings(payload, userId)
    return NextResponse.json({
      sucesso: true,
      configuracoes: result.settings,
      alterados: result.changedKeys,
      atualizadoEm: result.updatedAt,
      mensagem: result.changedKeys.length
        ? 'Configurações salvas e registradas na auditoria.'
        : 'Nenhuma alteração pendente para salvar.',
    })
  } catch (error) {
    console.error('Falha ao salvar configurações clínicas', error)
    return NextResponse.json(
      { sucesso: false, mensagem: 'Não foi possível salvar as configurações.' },
      { status: 500 },
    )
  }
}
