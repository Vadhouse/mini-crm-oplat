import type { Metadata, Viewport } from 'next'
import { Golos_Text } from 'next/font/google'
import type { ReactNode } from 'react'
import './globals.css'

const golos = Golos_Text({ subsets: ['cyrillic', 'latin'], variable: '--font' })

export const metadata: Metadata = { title: { default: 'Облік оплат', template: '%s - Облік оплат' }, description: 'Клієнти, рахунки й оплати' }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#173f35' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="uk" className={golos.variable}><body>{children}</body></html>
}
