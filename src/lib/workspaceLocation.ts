export type WorkspaceView = 'agenda' | 'pacientes' | 'pendencias' | 'intercorrencias' | 'relatorios'
const views: WorkspaceView[] = ['agenda', 'pacientes', 'pendencias', 'intercorrencias', 'relatorios']

export function readWorkspaceLocation(search: string, isAdmin: boolean) {
  const params = new URLSearchParams(search)
  const positiveId = (key: string) => {
    const raw = params.get(key) || ''
    return /^\d{1,10}$/.test(raw) && Number(raw) > 0 ? Number(raw) : undefined
  }
  const patientId = positiveId('paciente')
  const requested = params.get('tela') as WorkspaceView
  let view: WorkspaceView = views.includes(requested) ? requested : patientId ? 'pacientes' : 'agenda'
  if (view === 'relatorios' && !isAdmin) view = 'agenda'
  const rawDate = params.get('data') || ''
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) && !Number.isNaN(Date.parse(`${rawDate}T12:00:00`)) && new Date(`${rawDate}T12:00:00`).getDate() === Number(rawDate.slice(-2)) ? rawDate : undefined
  return { view, patientId, visitId: patientId ? positiveId('visita') : undefined, date, neighborhood: params.get('bairro') || '', search: params.get('busca') || '', nurseId: isAdmin ? positiveId('profissional') : undefined }
}
