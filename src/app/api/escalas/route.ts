import { NextRequest, NextResponse } from 'next/server'
import { getClinicalActor } from '@/lib/auth'
import { getActiveClinicalAccess } from '@/lib/activeAccessCache'
import { brazilDateKey } from '@/lib/clinicalPatientEligibility'
import { getVisitEligiblePatients } from '@/lib/patientQueries'
import { loadScaleCaregiversMap } from '@/lib/scaleCaregivers'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest) {
  const actor = await getClinicalActor(request)
  if (!actor) return NextResponse.json({ sucesso: false, mensagem: 'Sessão expirada' }, { status: 401 })
  const access = await getActiveClinicalAccess(actor.id)
  if (!access.active) return NextResponse.json({ sucesso: false, mensagem: 'Acesso clínico revogado.' }, { status: 403 })
  try {
    const date = request.nextUrl.searchParams.get('data') || brazilDateKey(new Date())!
    const patients = await getVisitEligiblePatients(date, '', 500, '', false, true)
    const scaleIds = patients.map(patient => Number(patient.escala_id))
    const staffByScale = await loadScaleCaregiversMap(scaleIds)
    const data = patients.map(patient => ({
      id: Number(patient.escala_id), codCli: Number(patient.id), idoso: patient.nome || patient.razao || `Idoso #${patient.id}`,
      contratante: patient.escala_contratante || patient.responsavel_nome || 'Não informado',
      cliente: patient.nome || patient.razao || `Idoso #${patient.id}`, status: 'ATIVO',
      dataInicio: patient.escala_inicio ? new Date(patient.escala_inicio).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : null,
      dataFim: patient.escala_fim ? new Date(patient.escala_fim).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : null,
      responsavel: patient.escala_responsavel || null, cuidadores: staffByScale.get(Number(patient.escala_id)) || [],
    }))
    return NextResponse.json({ sucesso: true, data }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao carregar escalas clínicas', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar as escalas ativas.' }, { status: 500 })
  }
}
