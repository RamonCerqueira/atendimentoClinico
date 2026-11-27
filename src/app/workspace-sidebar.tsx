'use client'

import { Activity, LogOut, type LucideIcon } from 'lucide-react'

export type WorkspaceView = 'agenda' | 'pacientes' | 'pendencias' | 'intercorrencias' | 'relatorios'

export default function WorkspaceSidebar({ navigation, view, onNavigate, userName, isAdmin, visitsCount, pendingCount, onSignOut }: {
  navigation: { key: string; label: string; icon: LucideIcon }[]
  view: WorkspaceView; onNavigate: (view: WorkspaceView) => void
  userName: string; isAdmin: boolean; visitsCount: number; pendingCount: number; onSignOut: () => void
}) {
  const initials = userName.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase()
  return <aside className="workspace-rail">
    <a className="rail-brand" href="?tela=agenda" onClick={event => { event.preventDefault(); onNavigate('agenda') }}>
      <img src="/logo01.svg" alt="Cuida Amor" />
      <span>cuida<span>amor.</span></span>
    </a>
    <nav className="rail-navigation" aria-label="Navegação principal">{navigation.map(item => {
      const count = item.key === 'agenda' ? visitsCount : item.key === 'pendencias' ? pendingCount : 0
      return <button type="button" key={item.key} className={`rail-item ${view === item.key ? 'active' : ''}`} aria-label={item.key === 'agenda' ? 'Meu dia' : item.label} aria-current={view === item.key ? 'page' : undefined} onClick={() => onNavigate(item.key as WorkspaceView)} title={item.label}>
        <span className="rail-icon"><item.icon size={21} strokeWidth={1.6} aria-hidden="true" />{count > 0 && <span className="rail-badge">{count > 99 ? '99+' : count}</span>}</span>
        <span>{item.key === 'agenda' ? 'Meu dia' : item.label}</span>
      </button>
    })}</nav>
    <div className="rail-footer"><Activity size={19} aria-label={isAdmin ? 'Coordenação clínica' : 'Equipe de enfermagem'} /><div className="rail-avatar" title={userName}>{initials}</div><button type="button" title="Sair" aria-label="Sair da conta" onClick={onSignOut}><LogOut size={18} /></button></div>
  </aside>
}
