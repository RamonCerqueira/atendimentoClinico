'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, BellOff } from 'lucide-react'
import type { ClinicalNotification } from '@/app/pending-workspace'

const STORAGE_KEY = 'cuidaamor-browser-alerts'

export function useBrowserClinicalAlerts(authenticated: boolean | null, notifications: ClinicalNotification[]) {
  const [supported, setSupported] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [permission, setPermission] = useState<NotificationPermission>('default')
  const seenIdsRef = useRef<Set<string> | null>(null)

  useEffect(() => {
    const ok = typeof window !== 'undefined' && 'Notification' in window
    setSupported(ok)
    if (!ok) return
    setPermission(Notification.permission)
    const saved = window.localStorage.getItem(STORAGE_KEY) === '1'
    setEnabled(saved && Notification.permission === 'granted')
  }, [])

  const toggle = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return
    if (enabled) {
      setEnabled(false)
      window.localStorage.setItem(STORAGE_KEY, '0')
      return
    }
    let perm = Notification.permission
    if (perm === 'default') {
      perm = await Notification.requestPermission()
      setPermission(perm)
    }
    if (perm === 'granted') {
      setEnabled(true)
      window.localStorage.setItem(STORAGE_KEY, '1')
    }
  }, [enabled])

  useEffect(() => {
    if (!authenticated) {
      seenIdsRef.current = null
      return
    }
    const currentIds = new Set(notifications.map(item => item.id))
    // Primeira carga: apenas memoriza os IDs existentes para não bombardear o usuário
    if (seenIdsRef.current === null) {
      seenIdsRef.current = currentIds
      return
    }
    if (!enabled || typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
      seenIdsRef.current = currentIds
      return
    }

    const freshUrgent = notifications.filter(
      item => !seenIdsRef.current!.has(item.id) && (item.type === 'client_request' || item.type === 'incident'),
    )
    seenIdsRef.current = currentIds

    if (!freshUrgent.length) return
    const first = freshUrgent[0]!
    const title = freshUrgent.length === 1
      ? `${first.title} · Cuida e Amor`
      : `${freshUrgent.length} novos alertas clínicos · Cuida e Amor`
    const body = freshUrgent.length === 1
      ? `${first.patientName}: ${first.detail}`
      : `Incluindo ${first.patientName} (${first.title}).`

    const sendNative = async () => {
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration()
          if (reg && 'showNotification' in reg) {
            await reg.showNotification(title, {
              body,
              icon: '/icon.svg',
              tag: `cuidaamor-alert-${first.id}`,
              data: { url: '/', visitId: first.visitId, patientId: first.patientId },
            })
            return
          }
        }
        new Notification(title, { body, icon: '/icon.svg' })
      } catch {
        /* Ignora restrições do navegador quando aba em background não suporta Notification direta */
      }
    }
    void sendNative()
  }, [authenticated, notifications, enabled])

  return { supported, enabled, permission, toggle }
}

export function BrowserAlertsToggle({
  supported,
  enabled,
  permission,
  onToggle,
}: {
  supported: boolean
  enabled: boolean
  permission: NotificationPermission
  onToggle: () => void
}) {
  if (!supported) return null
  const blocked = permission === 'denied'
  return (
    <div className="push-toggle-row">
      <div>
        <strong>Alertas em tempo real</strong>
        <span>
          {blocked
            ? 'Notificações bloqueadas no navegador.'
            : enabled
              ? 'Ativo para retornos do cliente e intercorrências.'
              : 'Avise imediatamente no dispositivo quando um cliente responder.'}
        </span>
      </div>
      <button
        type="button"
        className={`secondary small ${enabled ? 'is-active-alert' : ''}`}
        disabled={blocked}
        onClick={onToggle}
      >
        {enabled ? <><Bell size={13} />Ativo</> : <><BellOff size={13} />Ativar</>}
      </button>
    </div>
  )
}
