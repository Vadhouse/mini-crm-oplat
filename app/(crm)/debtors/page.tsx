import Link from 'next/link'
import { listDebtors, listManagers } from '../../../lib/crm.ts'
import { formatDate } from '../../../lib/dates.ts'
import { getDb } from '../../../lib/db.ts'
import { formatMoney } from '../../../lib/money.ts'
import { requireUser } from '../../../lib/session.ts'
import { FilterSelect } from '../../client.tsx'
import { Overdue, Tel } from '../../ui.tsx'

export const metadata = { title: 'Хто не оплатив' }

export default async function DebtorsPage({ searchParams }: { searchParams: Promise<{ manager?: string; show?: string }> }) {
  const user = await requireUser()
  const db = await getDb()
  const q = await searchParams
  const owner = user.role === 'owner'
  const managers = owner ? await listManagers(db) : []
  const managerId = managers.find((m) => String(m.id) === q.manager)?.id
  const overdueOnly = q.show === 'overdue'
  const debtors = await listDebtors(db, user, { managerId, overdueOnly })
  const link = (show?: string) => '/debtors?' + new URLSearchParams({ ...(show && { show }), ...(managerId && { manager: String(managerId) }) })

  return (
    <>
      <div className="head">
        <h1>Хто не оплатив</h1>
        <p className="big">{formatMoney(debtors.reduce((s, d) => s + d.balance, 0))}</p>
      </div>
      {owner && (
        <FilterSelect name="manager" label="Менеджер" options={[{ value: '', label: 'Усі менеджери' }, ...managers.map((m) => ({ value: String(m.id), label: m.name }))]} />
      )}
      <nav className="chips" aria-label="Які борги показати">
        <Link href={link()} aria-current={!overdueOnly || undefined}>Усі неоплачені</Link>
        <Link href={link('overdue')} aria-current={overdueOnly || undefined}>Лише прострочені</Link>
      </nav>
      {debtors.length ? (
        <ul className="debtors">
          {debtors.map((d) => (
            <li key={d.clientId} className={d.overdue ? 'late' : ''}>
              <div className="debtor">
                <span className="who">
                  <Link href={`/clients/${d.clientId}`}><b>{d.clientName}</b></Link>
                  <Tel phone={d.clientPhone} />
                  {owner && <small>{d.managerName}</small>}
                </span>
                <span className="sum">
                  <b>{formatMoney(d.balance)}</b>
                  {d.overdue ? <Overdue n={d.overdue} /> : <small>термін ще не настав</small>}
                </span>
              </div>
              <ul>
                {d.invoices.map((i) => (
                  <li key={i.id}>
                    <Link href={`/invoices/${i.id}`}>
                      <span>№{i.id}, до {formatDate(i.dueOn)}{d.invoices.length > 1 && i.overdue > 0 && <>, <Overdue n={i.overdue} /></>}</span>
                      <span>{formatMoney(i.balance)}{i.paid > 0 && <small> із {formatMoney(i.amount)}</small>}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">{overdueOnly ? 'Прострочених рахунків немає.' : 'Усі рахунки оплачено.'}</p>
      )}
    </>
  )
}
