import type { Metadata, Viewport } from 'next'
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
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  )
}
