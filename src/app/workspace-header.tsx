'use client'

import { Search } from 'lucide-react'
import type { ReactNode } from 'react'
import type { WorkspaceView } from './workspace-sidebar'

const titles: Record<WorkspaceView, string> = { agenda: 'Meu dia em campo', pacientes: 'Caderno de cuidado', pendencias: 'O que precisa de você', intercorrencias: 'Acompanhamento clínico', relatorios: 'Leitura da operação' }
export default function WorkspaceHeader({ view, onSearch, children }: { view: WorkspaceView; onSearch: () => void; children: ReactNode }) {
  return <header className="workspace-bar"><div className="workspace-bar-title"><span>CUIDA AMOR</span><strong>{titles[view]}</strong></div><button className="workspace-search" type="button" onClick={onSearch}><Search size={17} /><span>Encontrar um paciente</span><kbd>↗</kbd></button>{children}</header>
}
