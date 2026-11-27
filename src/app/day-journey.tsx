'use client'

import { useState } from 'react'
import { MapPin, Navigation, Route } from 'lucide-react'

type JourneyVisit = {
  VisitaId: number; CodCli?: number; DataHora: string; Status: string; NomePaciente?: string
  Endereco?: string; Bairro?: string; Cidade?: string
}

export default function DayJourney({ visits, date, loading, error }: {
  visits: JourneyVisit[]; date: string; loading: boolean; error: string
}) {
  const [loadedMap, setLoadedMap] = useState('')
  const stops = visits.filter(visit => ['PENDENTE', 'CONFIRMADA', 'EM_ATENDIMENTO'].includes(visit.Status))
    .slice().sort((a, b) => new Date(a.DataHora).getTime() - new Date(b.DataHora).getTime())
  const address = (visit: JourneyVisit) => [visit.Endereco, visit.Bairro, visit.Cidade].filter(Boolean).join(', ')
  const located = stops.filter(visit => visit.Endereco?.trim() && visit.Cidade?.trim())
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY
  // Embed directions supports at most 20 intermediate waypoints. Never omit stops silently.
  const canMap = Boolean(key && located.length && located.length <= 22 && !loading && !error)
  const params = new URLSearchParams({ key: key || '' })
  let mode = 'place'
  if (located.length > 1) {
    mode = 'directions'
    params.set('origin', address(located[0]!))
    params.set('destination', address(located[located.length - 1]!))
    params.set('mode', 'driving')
    if (located.length > 2) params.set('waypoints', located.slice(1, -1).map(address).join('|'))
  } else if (located.length) params.set('q', address(located[0]!))
  const mapUrl = `https://www.google.com/maps/embed/v1/${mode}?${params}`
  const mapIdentity = `${date}:${mapUrl}`

  return <section className="panel day-journey" aria-labelledby="day-journey-title">
    <header className="panel-heading"><div><span className="eyebrow">CUIDADO EM CAMPO</span><h2 id="day-journey-title"><Route size={18} aria-hidden="true" /> Percurso do dia</h2><p>{new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR')} · Sequência por horário de agendamento.</p></div></header>
    {loading ? <p className="journey-message" role="status">Atualizando percurso…</p> : error ? <p className="journey-message" role="alert">O percurso ficará disponível quando a agenda for atualizada.</p> : !stops.length ? <p className="journey-message">Nenhuma visita pendente de atendimento neste recorte.</p> : <div className="journey-layout">
      <div className="journey-stops"><ol>{stops.map((visit, index) => {
        const complete = Boolean(visit.Endereco?.trim() && visit.Cidade?.trim())
        const navigation = new URLSearchParams({ api: '1', destination: address(visit), travelmode: 'driving', dir_action: 'navigate' })
        return <li key={visit.VisitaId}><span className="journey-stop-number" aria-label={`Parada ${index + 1}`}>{index + 1}</span><div className="journey-stop-copy"><small>{new Date(visit.DataHora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}{visit.Status === 'EM_ATENDIMENTO' ? ' · Em atendimento' : ''}</small><strong>{visit.NomePaciente || `Visita #${visit.VisitaId}`}</strong><span>{address(visit) || 'Endereço não informado'}</span>{complete ? <a className="secondary" href={`https://www.google.com/maps/dir/?${navigation}`} target="_blank" rel="noreferrer"><Navigation size={16} aria-hidden="true" />Navegar até a visita</a> : <span className="journey-warning">Confira o endereço e a cidade antes de sair.</span>}</div></li>
      })}</ol><p className="journey-note">Visitas realizadas e canceladas ficam fora deste percurso. A ordem dos agendamentos é preservada.</p></div>
      <div className="journey-map">{canMap && loadedMap === mapIdentity ? <iframe key={mapIdentity} title="Mapa do percurso entre as visitas do dia" src={mapUrl} allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /> : <div className="journey-map-placeholder"><MapPin size={30} aria-hidden="true" /><strong>Seu caminho entre os cuidados</strong><p>{!key ? 'Use a navegação de cada visita para abrir o trajeto no Google Maps.' : !located.length ? 'Complete os endereços para visualizar o mapa.' : located.length > 22 ? 'Este percurso excede o limite do mapa. Use a navegação por visita.' : 'Visualize o percurso entre os endereços. A navegação de cada visita usa sua localização no Google Maps.'}</p>{canMap && <button type="button" className="primary" onClick={() => setLoadedMap(mapIdentity)}>Carregar mapa do percurso</button>}</div>}{located.length < stops.length && <p className="journey-note">{stops.length - located.length} visita(s) com endereço incompleto ficam fora do mapa.</p>}</div>
    </div>}
  </section>
}
