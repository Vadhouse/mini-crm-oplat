import Link from 'next/link'
import { listInvoices, listManagers } from '../../lib/crm.ts'
import { getDb } from '../../lib/db.ts'
import { formatMoney } from '../../lib/money.ts'
import { requireUser } from '../../lib/session.ts'
import { STATUS_LABEL, type Status } from '../../lib/status.ts'
import { FilterSelect } from '../client.tsx'
import { InvoiceRow } from '../ui.tsx'

type Search = Promise<{ status?: string; manager?: string }>

export default async function InvoicesPage({ searchParams }: { searchParams: Search }) {
  const user = await requireUser()
  const db = await getDb()
  const q = await searchParams
  const owner = user.role === 'owner'
  const status = Object.hasOwn(STATUS_LABEL, String(q.status)) ? (q.status as Status) : undefined
  const managers = owner ? await listManagers(db) : []
  const managerId = managers.find((m) => String(m.id) === q.manager)?.id
  const all = await listInvoices(db, user, { managerId })
  const shown = status ? all.filter((i) => i.status === status) : all
  const link = (s?: string) => '/?' + new URLSearchParams({ ...(s && { status: s }), ...(managerId && { manager: String(managerId) }) })
  const sum = (f: (i: (typeof all)[number]) => number) => formatMoney(all.reduce((s, i) => s + f(i), 0))

  return (
    <>
      <div className="head">
        <h1>Рахунки</h1>
        <Link className="btn primary" href="/invoices/new">Новий рахунок</Link>
      </div>
      <dl className="totals">
        <div><dt>Чекаємо оплату</dt><dd>{sum((i) => i.balance)}</dd></div>
        <div className="late"><dt>З них прострочено</dt><dd>{sum((i) => (i.overdue ? i.balance : 0))}</dd></div>
        <div><dt>Отримано</dt><dd>{sum((i) => (i.status === 'refund' ? 0 : i.paid))}</dd></div>
      </dl>
      {owner && (
        <FilterSelect name="manager" label="Менеджер" options={[{ value: '', label: 'Усі менеджери' }, ...managers.map((m) => ({ value: String(m.id), label: m.name }))]} />
      )}
      <nav className="chips" aria-label="Статус">
        <Link href={link()} aria-current={!status || undefined}>Усі {all.length}</Link>
        {Object.entries(STATUS_LABEL).map(([s, label]) => (
          <Link key={s} href={link(s)} aria-current={status === s || undefined}>{label} {all.filter((i) => i.status === s).length}</Link>
        ))}
      </nav>
      {shown.length ? (
        <ul className="list">{shown.map((i) => <InvoiceRow key={i.id} invoice={i} manager={owner} />)}</ul>
      ) : (
        <p className="empty">{all.length ? 'Рахунків із таким статусом немає.' : 'Рахунків ще немає. Створіть перший.'}</p>
      )}
    </>
  )
}
