'use client'

import React from 'react'
import { MoreHorizontal, X, type LucideIcon } from 'lucide-react'

export type NavItemDef = {
  key: string
  label: string
  icon: LucideIcon
}

export function MobileAdminMoreNav({
  items,
  activeView,
  open,
  onToggle,
  onSelect,
}: {
  items: NavItemDef[]
  activeView: string
  open: boolean
  onToggle: () => void
  onSelect: (key: string) => void
}) {
  if (!items.length) return null
  const hasActiveInside = items.some(item => item.key === activeView)
  return (
    <>
      <button
        type="button"
        className={`nav-item nav-item-mobile-more ${hasActiveInside || open ? 'active' : ''}`}
        onClick={onToggle}
        aria-expanded={open}
        aria-label="Mais opções administrativas"
        title="Mais"
      >
        <span className="nav-icon-box"><MoreHorizontal size={19} strokeWidth={1.9} /></span>
        <span className="nav-label">Mais</span>
      </button>

      {open && (
        <div className="mobile-more-backdrop" role="presentation" onClick={onToggle}>
          <div className="mobile-more-sheet" role="dialog" aria-label="Menu administrativo" onClick={e => e.stopPropagation()}>
            <div className="mobile-more-head">
              <strong>Administração</strong>
              <button type="button" className="icon-button" onClick={onToggle} aria-label="Fechar menu"><X size={16} /></button>
            </div>
            <div className="mobile-more-list">
              {items.map(item => (
                <button
                  key={item.key}
                  type="button"
                  className={`mobile-more-item ${activeView === item.key ? 'active' : ''}`}
                  onClick={() => {
                    onSelect(item.key)
                    onToggle()
                  }}
                >
                  <item.icon size={18} strokeWidth={1.9} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
