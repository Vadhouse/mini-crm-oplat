import { randomUUID } from 'node:crypto'
import Link from 'next/link'
import { getInvoice, listEvents, listPayments } from '../../../../lib/crm.ts'
import { formatDate, formatTime, today } from '../../../../lib/dates.ts'
import { getDb } from '../../../../lib/db.ts'
import { found } from '../../../../lib/found.ts'
import { formatMoney } from '../../../../lib/money.ts'
import { requireUser } from '../../../../lib/session.ts'
import { addPaymentAction, setStageAction, updateInvoiceAction, voidPaymentAction } from '../../../actions.ts'
import { Form } from '../../../client.tsx'
import { InvoiceFields } from '../../../fields.tsx'
import { Badge, Bar, Overdue, Tel } from '../../../ui.tsx'

export const metadata = { title: 'Рахунок' }

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const db = await getDb()
  const inv = await found(getInvoice(db, user, Number((await params).id)))
  const payments = await listPayments(db, user, inv.id)
  const events = await listEvents(db, user, inv.id)
  const refund = inv.status === 'refund'
  const stage = (to: string, submit: string, tone: 'quiet' | 'danger', confirm?: string) => (
    <Form key={to} className="inline" action={setStageAction} submit={submit} tone={tone} confirm={confirm}>
      <input type="hidden" name="id" value={inv.id} />
      <input type="hidden" name="stage" value={to} />
    </Form>
  )

  return (
    <div className="narrow">
      <p className="crumb"><Link href={`/clients/${inv.clientId}`}>{inv.clientName}</Link> <Tel phone={inv.clientPhone} /></p>
      <div className="head">
        <h1>Рахунок №{inv.id}</h1>
        <Badge status={inv.status} />
      </div>
      <p className="sub">{inv.subject}</p>

      <section className="money">
        <p className="label">{refund ? 'Сума до повернення' : 'Залишок'}</p>
        <p className="big">{formatMoney(refund ? inv.paid : inv.balance)}</p>
        <Bar invoice={inv} />
        <p className="facts">
          <span>Сума {formatMoney(inv.amount)}</span>
          <span>Сплачено {formatMoney(inv.paid)}</span>
          <span>Оплатити до {formatDate(inv.dueOn)}</span>
          <span>Менеджер {inv.managerName}</span>
          <Overdue n={inv.overdue} />
        </p>
      </section>

      {inv.balance > 0 && (
        <section>
          <h2>Внести оплату</h2>
          <Form action={addPaymentAction} submit="Внести оплату" done="Оплату внесено">
            <input type="hidden" name="id" value={inv.id} />
            <input type="hidden" name="requestKey" value={randomUUID()} />
            <div className="pair">
              <label>Сума, грн<input name="amount" inputMode="decimal" autoComplete="off" /></label>
              <label>Дата<input name="paidOn" type="date" defaultValue={today()} max={today()} /></label>
            </div>
            <label>Примітка<input name="note" maxLength={200} autoComplete="off" placeholder="Можна не заповнювати" /></label>
          </Form>
        </section>
      )}

      <section>
        <h2>Оплати</h2>
        {payments.length ? (
          <ul className="payments">
            {payments.map((p) => (
              <li key={p.id} className={p.voidedBy ? 'void' : ''}>
                <span>
                  <b>{formatMoney(p.amount)}</b>
                  <small>{formatDate(p.paidOn)}, {p.author}{p.note && `, ${p.note}`}</small>
                </span>
                {p.voidedBy ? <small>скасовано, {p.voidedBy}</small> : !refund && (
                  <Form className="inline" action={voidPaymentAction} submit="Скасувати" tone="quiet" confirm={`Скасувати оплату ${formatMoney(p.amount)}? Залишок збільшиться на цю суму.`}>
                    <input type="hidden" name="id" value={inv.id} />
                    <input type="hidden" name="paymentId" value={p.id} />
                  </Form>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="empty">Оплат ще немає.</p>}
      </section>

      {(inv.status === 'issued' || inv.status === 'awaiting' || (user.role === 'owner' && inv.paid > 0)) && (
        <section>
          <h2>Статус</h2>
          <div className="actions">
            {inv.status === 'issued' && stage('awaiting', 'Поставити «Очікуємо»', 'quiet')}
            {inv.status === 'awaiting' && stage('issued', 'Повернути «Виставлено»', 'quiet')}
            {user.role === 'owner' && inv.paid > 0 && !refund &&
              stage('refund', 'Поставити «Повернення»', 'danger', `Поставити «Повернення»? Клієнту треба повернути ${formatMoney(inv.paid)}, нові оплати за рахунком не прийматимуться.`)}
            {user.role === 'owner' && refund && stage('issued', 'Зняти «Повернення»', 'quiet')}
          </div>
        </section>
      )}

      {!refund && (
        <details className="edit">
          <summary>Змінити рахунок</summary>
          <Form key={`${inv.subject}|${inv.amount}|${inv.issuedOn}|${inv.dueOn}`} action={updateInvoiceAction} submit="Зберегти" done="Збережено">
            <input type="hidden" name="id" value={inv.id} />
            <InvoiceFields invoice={inv} />
          </Form>
        </details>
      )}

      <details className="edit">
        <summary>Історія змін</summary>
        <ul className="events">{events.map((e) => <li key={e.id}><small>{formatTime(e.at)}, {e.author}</small>{e.text}</li>)}</ul>
      </details>
    </div>
  )
}
