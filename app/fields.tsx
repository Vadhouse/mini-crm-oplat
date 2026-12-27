import type { Client, Invoice } from '../lib/crm.ts'
import { addDays, today } from '../lib/dates.ts'
import { moneyInput } from '../lib/money.ts'

export function ClientFields({ client, managers }: { client?: Client; managers: { id: number; name: string }[] | null }) {
  return (
    <>
      <label>Назва або ім'я<input name="name" defaultValue={client?.name} maxLength={120} autoComplete="off" /></label>
      <label>Телефон<input name="phone" type="tel" defaultValue={client?.phone} maxLength={30} autoComplete="off" /></label>
      {managers && (
        <label>
          Менеджер
          <select name="managerId" defaultValue={client?.managerId ?? ''}>
            <option value="" disabled>Оберіть</option>
            {managers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
      )}
    </>
  )
}

export function InvoiceFields({ invoice }: { invoice?: Invoice }) {
  const now = today()
  return (
    <>
      <label>За що<input name="subject" defaultValue={invoice?.subject} maxLength={200} autoComplete="off" placeholder="Наприклад, меблі для офісу" /></label>
      <label>Сума, грн<input name="amount" inputMode="decimal" defaultValue={invoice && moneyInput(invoice.amount)} autoComplete="off" /></label>
      <div className="pair">
        <label>Дата рахунку<input name="issuedOn" type="date" defaultValue={invoice?.issuedOn ?? now} /></label>
        <label>Оплатити до<input name="dueOn" type="date" defaultValue={invoice?.dueOn ?? addDays(now, 7)} /></label>
      </div>
    </>
  )
}
