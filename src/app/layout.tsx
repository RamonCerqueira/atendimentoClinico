import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/inter'
import '@fontsource-variable/plus-jakarta-sans'
import './styles.css'
import './patient-details.css'
import './reports.css'
import './premium.css'

export const metadata: Metadata = {
  title: 'Atendimento Clínico · Cuida e Amor',
  description: 'Agenda de visitas e evolução clínica Cuida e Amor',
  manifest: '/manifest.json',
  icons: {
    icon: '/logo01.svg',
    shortcut: '/logo01.svg',
    apple: '/logo01.svg',
  },
}
export const viewport: Viewport = { themeColor: '#E0428C' }

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  )
}
