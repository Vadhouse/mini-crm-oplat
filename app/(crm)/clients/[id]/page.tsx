import Link from 'next/link'
import { getClient, listInvoices, listManagers } from '../../../../lib/crm.ts'
import { getDb } from '../../../../lib/db.ts'
import { found } from '../../../../lib/found.ts'
import { formatMoney } from '../../../../lib/money.ts'
import { requireUser } from '../../../../lib/session.ts'
import { updateClientAction } from '../../../actions.ts'
import { Form } from '../../../client.tsx'
import { ClientFields } from '../../../fields.tsx'
import { InvoiceRow, Tel } from '../../../ui.tsx'

export const metadata = { title: 'Клієнт' }

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const db = await getDb()
  const client = await found(getClient(db, user, Number((await params).id)))
  const invoices = await listInvoices(db, user, { clientId: client.id })
  const balance = invoices.reduce((s, i) => s + i.balance, 0)
  return (
    <>
      <div className="head">
        <div>
          <h1>{client.name}</h1>
          <p className="sub"><Tel phone={client.phone} /> <span>Менеджер: {client.managerName}</span></p>
        </div>
        <Link className="btn primary" href={`/invoices/new?client=${client.id}`}>Новий рахунок</Link>
      </div>
      <p className="big">{balance ? `Борг ${formatMoney(balance)}` : 'Боргу немає'}</p>
      {invoices.length ? <ul className="list">{invoices.map((i) => <InvoiceRow key={i.id} invoice={i} client={false} />)}</ul> : <p className="empty">Рахунків ще немає.</p>}
      <details className="edit">
        <summary>Змінити дані клієнта</summary>
        <Form key={`${client.name}|${client.phone}|${client.managerId}`} action={updateClientAction} submit="Зберегти" done="Збережено">
          <input type="hidden" name="id" value={client.id} />
          <ClientFields client={client} managers={user.role === 'owner' ? await listManagers(db) : null} />
        </Form>
      </details>
    </>
  )
}
