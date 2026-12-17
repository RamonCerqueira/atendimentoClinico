import { NextRequest, NextResponse } from 'next/server'
import { getClinicalActor } from '@/lib/auth'
import { getActiveClinicalAccess } from '@/lib/activeAccessCache'
import { brazilDateKey } from '@/lib/clinicalPatientEligibility'
import { getVisitEligiblePatients } from '@/lib/patientQueries'
import { loadScaleCaregiversMap } from '@/lib/scaleCaregivers'
import { getClinicalSettings } from '@/lib/clinicalSettings'
import { hasPrivilegedAccess } from '@/lib/profileAccess'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest) {
  const actor = await getClinicalActor(request)
  if (!actor) return NextResponse.json({ sucesso: false, mensagem: 'Sessão expirada' }, { status: 401 })
  const access = await getActiveClinicalAccess(actor.id)
  if (!access.active) return NextResponse.json({ sucesso: false, mensagem: 'Acesso clínico revogado.' }, { status: 403 })
  try {
    const settings = await getClinicalSettings()
    const isAdmin = hasPrivilegedAccess(request)
    const restrictToNurse = !isAdmin && settings.restringirPacientesCarteiraEnfermeira ? actor.id : null
    const params = request.nextUrl.searchParams
    const requestedDate = params.get('data') || brazilDateKey(new Date())!
    const exactCodCliRaw = Number(params.get('codCli'))
    const exactCodCli = Number.isInteger(exactCodCliRaw) && exactCodCliRaw > 0 ? exactCodCliRaw : null
    const data = await getVisitEligiblePatients(
      requestedDate,
      params.get('busca') || '',
      Number(params.get('limit') || 8),
      params.get('bairro') || '',
      params.get('bairroExato') === '1',
      false,
      exactCodCli ? false : settings.exigirEscalaAtiva,
      exactCodCli ? null : restrictToNurse,
      exactCodCli,
    )
    const scaleIds = data.map(row => Number(row.escala_id))
    const teamByScale = await loadScaleCaregiversMap(scaleIds)
    const pacientes = data.map(row => ({
      id: Number(row.id), responsavel_id: row.responsavel_id == null ? undefined : Number(row.responsavel_id),
      nome: row.nome, razao: row.razao, cpf_cnpj: row.cpf_cnpj,
      data_nascimento: row.data_nascimento ? new Date(row.data_nascimento).toISOString().slice(0, 10) : null,
      sexo: row.sexo, telefone: row.telefone, celular: row.celular, email: row.email,
      endereco: row.endereco, complemento: row.complemento, numero: row.numero,
      bairro: row.bairro, cidade: row.cidade, estado: row.estado, cep: row.cep,
      segmento: row.segmento, cod_segmento: row.cod_segmento, status: 'ATIVO', responsavel_nome: row.responsavel_nome,
      escala_id: row.escala_id == null ? null : Number(row.escala_id),
      escala_inicio: row.escala_inicio, escala_fim: row.escala_fim,
      escala_responsavel: row.escala_responsavel, escala_contratante: row.escala_contratante,
      escala_cuidadores: row.escala_id == null ? [] : teamByScale.get(Number(row.escala_id)) || [],
    }))
    return NextResponse.json({ sucesso: true, data: pacientes, clientes: pacientes }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao carregar idosos elegíveis', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar idosos com escala elegível.' }, { status: 500 })
  }
}
