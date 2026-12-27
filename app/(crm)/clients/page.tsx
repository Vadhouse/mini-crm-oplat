import Link from 'next/link'
import { listClients } from '../../../lib/crm.ts'
import { plural } from '../../../lib/dates.ts'
import { getDb } from '../../../lib/db.ts'
import { formatMoney } from '../../../lib/money.ts'
import { requireUser } from '../../../lib/session.ts'
import { Overdue } from '../../ui.tsx'

export const metadata = { title: 'Клієнти' }

export default async function ClientsPage() {
  const user = await requireUser()
  const clients = await listClients(await getDb(), user)
  return (
    <>
      <div className="head">
        <h1>Клієнти</h1>
        <Link className="btn primary" href="/clients/new">Новий клієнт</Link>
      </div>
      {clients.length ? (
        <ul className="list">
          {clients.map((c) => (
            <li key={c.id}>
              <Link className="row" href={`/clients/${c.id}`}>
                <span className="who">
                  <b>{c.name}</b>
                  <small>{c.invoices ? plural(c.invoices, 'рахунок', 'рахунки', 'рахунків') : 'ще без рахунків'}{user.role === 'owner' && `, ${c.managerName}`}</small>
                </span>
                <span className="sum">
                  <b>{c.balance ? formatMoney(c.balance) : 'боргу немає'}</b>
                  <Overdue n={c.overdue} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="empty">Клієнтів ще немає. Додайте першого.</p>}
    </>
  )
}
