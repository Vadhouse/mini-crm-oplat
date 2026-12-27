import { listManagers } from '../../../../lib/crm.ts'
import { getDb } from '../../../../lib/db.ts'
import { requireUser } from '../../../../lib/session.ts'
import { createClientAction } from '../../../actions.ts'
import { Form } from '../../../client.tsx'
import { ClientFields } from '../../../fields.tsx'

export const metadata = { title: 'Новий клієнт' }

export default async function NewClientPage() {
  const user = await requireUser()
  return (
    <div className="narrow">
      <h1>Новий клієнт</h1>
      <Form action={createClientAction} submit="Додати клієнта">
        <ClientFields managers={user.role === 'owner' ? await listManagers(await getDb()) : null} />
      </Form>
    </div>
  )
}
