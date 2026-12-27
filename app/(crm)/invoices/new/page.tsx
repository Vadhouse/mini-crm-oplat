import { randomUUID } from 'node:crypto'
import Link from 'next/link'
import { listClients } from '../../../../lib/crm.ts'
import { getDb } from '../../../../lib/db.ts'
import { requireUser } from '../../../../lib/session.ts'
import { createInvoiceAction } from '../../../actions.ts'
import { Form } from '../../../client.tsx'
import { InvoiceFields } from '../../../fields.tsx'

export const metadata = { title: 'Новий рахунок' }

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const user = await requireUser()
  const clients = await listClients(await getDb(), user)
  const wanted = (await searchParams).client
  const chosen = clients.find((c) => String(c.id) === wanted)
  return (
    <div className="narrow">
      <h1>Новий рахунок</h1>
      {clients.length ? (
        <Form action={createInvoiceAction} submit="Виставити рахунок">
          <input type="hidden" name="requestKey" value={randomUUID()} />
          <label>
            Клієнт
            <select name="clientId" defaultValue={chosen?.id ?? ''}>
              <option value="" disabled>Оберіть клієнта</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <InvoiceFields />
        </Form>
      ) : <p className="empty">Спершу додайте клієнта. <Link href="/clients/new">Новий клієнт</Link></p>}
    </div>
  )
}
