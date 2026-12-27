import Link from 'next/link'
import type { ReactNode } from 'react'
import { requireUser } from '../../lib/session.ts'
import { logoutAction } from '../actions.ts'
import { Tabs } from '../client.tsx'

export default async function CrmLayout({ children }: { children: ReactNode }) {
  const user = await requireUser()
  return (
    <>
      <header className="top">
        <Link href="/" className="brand">Облік оплат</Link>
        <Tabs />
        <form action={logoutAction} className="me">
          <span>{user.name}<small>{user.role === 'owner' ? 'власник' : 'менеджер'}</small></span>
          <button className="out">Вийти</button>
        </form>
      </header>
      <main className="page">{children}</main>
    </>
  )
}
