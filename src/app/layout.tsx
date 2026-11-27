import type { Metadata, Viewport } from 'next'
import { Inter, Plus_Jakarta_Sans } from 'next/font/google'
import './styles.css'
import './patient-details.css'
import './reports.css'
import './premium.css'
import './day-journey.css'

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
  weight: ['400', '500', '600', '700'],
})

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-jakarta',
  weight: ['500', '600', '700', '800'],
})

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
export const viewport: Viewport = { themeColor: '#9e486c' }

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR" className={`${inter.variable} ${jakarta.variable}`}><body>{children}</body></html>
}
