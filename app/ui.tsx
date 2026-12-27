import Link from 'next/link'
import { formatDate, plural } from '../lib/dates.ts'
import type { Invoice } from '../lib/crm.ts'
import { formatMoney } from '../lib/money.ts'
import { STATUS_LABEL, type Status } from '../lib/status.ts'

export const days = (n: number) => plural(n, 'день', 'дні', 'днів')

export const Badge = ({ status }: { status: Status }) => <span className={`badge ${status}`}>{STATUS_LABEL[status]}</span>

export const Overdue = ({ n }: { n: number }) => (n > 0 ? <span className="overdue">прострочено {days(n)}</span> : null)

export const Tel = ({ phone }: { phone: string }) =>
  phone ? <a className="tel" href={`tel:${phone.replace(/[^\d+]/g, '')}`}>{phone}</a> : null

export function Bar({ invoice: i }: { invoice: Invoice }) {
  const pct = Math.min(100, Math.floor((i.paid / i.amount) * 100))
  return (
    <div className={`bar ${i.status}`} role="img" aria-label={`Сплачено ${pct}%`}>
      <i style={{ width: `${pct}%` }} />
    </div>
  )
}

export function InvoiceRow({ invoice: i, client = true, manager = false }: { invoice: Invoice; client?: boolean; manager?: boolean }) {
  return (
    <li>
      <Link className="row" href={`/invoices/${i.id}`}>
        <span className="who">
          <b>{client ? i.clientName : i.subject}</b>
          <small>№{i.id}{client && `, ${i.subject}`}{manager && `, ${i.managerName}`}</small>
        </span>
        <span className="sum">
          <b>{formatMoney(i.balance > 0 ? i.balance : i.amount)}</b>
          <small>{i.balance > 0 ? (i.paid ? `залишок із ${formatMoney(i.amount)}` : 'до сплати') : i.status === 'refund' ? 'сума рахунку' : 'сплачено'}</small>
        </span>
        <span className="state">
          <Badge status={i.status} />
          {i.overdue > 0 ? <Overdue n={i.overdue} /> : i.balance > 0 && <small>до {formatDate(i.dueOn)}</small>}
        </span>
        <Bar invoice={i} />
      </Link>
    </li>
  )
}
