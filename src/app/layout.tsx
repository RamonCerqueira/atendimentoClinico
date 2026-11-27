import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/inter'
import '@fontsource-variable/plus-jakarta-sans'
import './styles.css'
import './patient-details.css'
import './reports.css'
import './workspace.css'
import './day-journey.css'
import './field-workspace.css'

export const metadata: Metadata = {
  title: 'Atendimento Clínico · Cuida Amor',
  description: 'Agenda de visitas e evolução clínica Cuida Amor',
  manifest: '/manifest.json',
  icons: {
    icon: '/logo01.svg',
    shortcut: '/logo01.svg',
    apple: '/logo01.svg',
  },
}
export const viewport: Viewport = { themeColor: '#87465f', width: 'device-width', initialScale: 1, viewportFit: 'cover' }

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body>{children}</body></html>
}
