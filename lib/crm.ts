/**
 * Усі правила системи. Кожна функція отримує користувача і сама перевіряє доступ,
 * тож сторінка чи форма не може його обійти.
 */
import type { Db, Queryable, Row } from './db.ts'
import { formatDate, isDate, today } from './dates.ts'
import { formatMoney, parseMoney } from './money.ts'
import { balanceOf, overdueDays, statusOf, type Stage, type Status } from './status.ts'

export type User = { id: number; login: string; name: string; role: 'manager' | 'owner' }
export type Client = { id: number; name: string; phone: string; managerId: number; managerName: string }
export type ClientSummary = Client & { invoices: number; balance: number; overdue: number }
export type Invoice = {
  id: number
  clientId: number
  clientName: string
  clientPhone: string
  managerId: number
  managerName: string
  subject: string
  amount: number
  paid: number
  balance: number
  issuedOn: string
  dueOn: string
  stage: Stage
  status: Status
  overdue: number
}
export type Payment = { id: number; amount: number; paidOn: string; note: string; author: string; voidedBy: string | null }
export type Event = { id: number; text: string; author: string; at: string }

/** Помилка, текст якої можна показати людині. */
export class UserError extends Error {}

const NOT_FOUND = 'Запис не знайдено'
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

const text = (value: string, label: string, max: number, required = true) => {
  const s = value.trim().replace(/\s+/g, ' ')
  if (required && !s) throw new UserError(`Заповніть поле «${label}»`)
  if (s.length > max) throw new UserError(`Поле «${label}» задовге, максимум ${max} символів`)
  return s
}
const money = (value: string) => {
  const m = parseMoney(value)
  if (m === null) throw new UserError('Введіть суму більшу за нуль, наприклад 12500 або 12500,50')
  return m
}
const date = (value: string, label: string) => {
  if (!isDate(value)) throw new UserError(`Вкажіть дату в полі «${label}»`)
  return value
}
const key = (value: string) => {
  if (!UUID.test(value)) throw new UserError('Оновіть сторінку і спробуйте ще раз')
  return value
}
const validId = (id: number) => {
  if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) throw new UserError(NOT_FOUND)
  return id
}
const ownerOnly = (user: User, message: string) => {
  if (user.role !== 'owner') throw new UserError(message)
}

const log = (q: Queryable, invoiceId: number, user: User, message: string) =>
  q.query('INSERT INTO events (invoice_id, user_id, text) VALUES ($1, $2, $3)', [invoiceId, user.id, message])

// Умова доступу одна на всю систему: власник бачить усе, менеджер - лише своїх клієнтів.
const visible = (user: User, params: unknown[]) => {
  if (user.role === 'owner') return 'TRUE'
  params.push(user.id)
  return `c.manager_id = $${params.length}`
}

const INVOICE = `
  SELECT i.id, i.client_id, i.subject, i.amount, i.stage, i.issued_on::text, i.due_on::text,
         c.name AS client_name, c.phone AS client_phone, c.manager_id, u.name AS manager_name,
         COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = i.id AND p.voided_at IS NULL), 0) AS paid
  FROM invoices i JOIN clients c ON c.id = i.client_id JOIN users u ON u.id = c.manager_id`

function toInvoice(r: Row, now = today()): Invoice {
  const amount = Number(r.amount)
  const paid = Number(r.paid)
  const balance = balanceOf(r.stage, amount, paid)
  return {
    id: r.id,
    clientId: r.client_id,
    clientName: r.client_name,
    clientPhone: r.client_phone,
    managerId: r.manager_id,
    managerName: r.manager_name,
    subject: r.subject,
    amount,
    paid,
    balance,
    issuedOn: r.issued_on,
    dueOn: r.due_on,
    stage: r.stage,
    status: statusOf(r.stage, amount, paid),
    overdue: overdueDays(r.due_on, balance, now),
  }
}

export async function listManagers(db: Queryable): Promise<{ id: number; name: string }[]> {
  const { rows } = await db.query(`SELECT id, name FROM users WHERE role = 'manager' ORDER BY name`)
  return rows.map((r) => ({ id: r.id, name: r.name }))
}

// ---------- Клієнти ----------

export async function getClient(db: Queryable, user: User, id: number): Promise<Client> {
  const params: unknown[] = [validId(id)]
  const { rows } = await db.query(
    `SELECT c.id, c.name, c.phone, c.manager_id, u.name AS manager_name
     FROM clients c JOIN users u ON u.id = c.manager_id WHERE c.id = $1 AND ${visible(user, params)}`,
    params,
  )
  const r = rows[0]
  // Чужий клієнт і неіснуючий виглядають однаково, щоб не підказувати, що він є.
  if (!r) throw new UserError(NOT_FOUND)
  return { id: r.id, name: r.name, phone: r.phone, managerId: r.manager_id, managerName: r.manager_name }
}

export async function listClients(db: Queryable, user: User): Promise<ClientSummary[]> {
  const params: unknown[] = []
  const { rows } = await db.query(
    `SELECT c.id, c.name, c.phone, c.manager_id, u.name AS manager_name
     FROM clients c JOIN users u ON u.id = c.manager_id WHERE ${visible(user, params)} ORDER BY c.name, c.id`,
    params,
  )
  const invoices = await listInvoices(db, user)
  return rows.map((r) => {
    const own = invoices.filter((i) => i.clientId === r.id)
    return {
      id: r.id,
      name: r.name,
      phone: r.phone,
      managerId: r.manager_id,
      managerName: r.manager_name,
      invoices: own.length,
      balance: own.reduce((s, i) => s + i.balance, 0),
      overdue: Math.max(0, ...own.map((i) => i.overdue)),
    }
  })
}

export type ClientInput = { name: string; phone: string; managerId?: number }

async function pickManager(db: Queryable, user: User, managerId: number | undefined) {
  if (user.role === 'manager') return user.id
  const managers = await listManagers(db)
  if (!managers.some((m) => m.id === managerId)) throw new UserError('Оберіть менеджера')
  return managerId!
}

const phone = (value: string) => {
  const s = text(value, 'Телефон', 30, false)
  if (s && !/^\+?[\d\s()-]{5,}$/.test(s)) throw new UserError('Перевірте телефон: лише цифри, пробіли, дужки й дефіси')
  return s
}

export async function createClient(db: Db, user: User, input: ClientInput): Promise<number> {
  const name = text(input.name, 'Назва', 120)
  const tel = phone(input.phone)
  const manager = await pickManager(db, user, input.managerId)
  const { rows } = await db.query('INSERT INTO clients (name, phone, manager_id) VALUES ($1, $2, $3) RETURNING id', [name, tel, manager])
  return rows[0].id
}

export async function updateClient(db: Db, user: User, id: number, input: ClientInput): Promise<void> {
  const name = text(input.name, 'Назва', 120)
  const tel = phone(input.phone)
  await getClient(db, user, id)
  const manager = await pickManager(db, user, input.managerId)
  await db.query('UPDATE clients SET name = $2, phone = $3, manager_id = $4 WHERE id = $1', [id, name, tel, manager])
}

// ---------- Рахунки ----------

export type InvoiceFilter = { status?: Status; clientId?: number; managerId?: number }

export async function listInvoices(db: Queryable, user: User, filter: InvoiceFilter = {}): Promise<Invoice[]> {
  const params: unknown[] = []
  const where = [visible(user, params)]
  if (filter.clientId) where.push(`c.id = $${params.push(filter.clientId)}`)
  if (filter.managerId) where.push(`c.manager_id = $${params.push(filter.managerId)}`)
  const { rows } = await db.query(`${INVOICE} WHERE ${where.join(' AND ')} ORDER BY i.id DESC`, params)
  const now = today()
  const all = rows.map((r) => toInvoice(r, now))
  return filter.status ? all.filter((i) => i.status === filter.status) : all
}

export async function getInvoice(db: Queryable, user: User, id: number): Promise<Invoice> {
  const params: unknown[] = [validId(id)]
  const { rows } = await db.query(`${INVOICE} WHERE i.id = $1 AND ${visible(user, params)}`, params)
  if (!rows[0]) throw new UserError(NOT_FOUND)
  return toInvoice(rows[0])
}

export async function listPayments(db: Queryable, user: User, invoiceId: number): Promise<Payment[]> {
  await getInvoice(db, user, invoiceId)
  const { rows } = await db.query(
    `SELECT p.id, p.amount, p.paid_on::text, p.note, u.name AS author, v.name AS voided_by
     FROM payments p JOIN users u ON u.id = p.created_by LEFT JOIN users v ON v.id = p.voided_by
     WHERE p.invoice_id = $1 ORDER BY p.paid_on, p.id`,
    [invoiceId],
  )
  return rows.map((r) => ({ id: r.id, amount: Number(r.amount), paidOn: r.paid_on, note: r.note, author: r.author, voidedBy: r.voided_by }))
}

export async function listEvents(db: Queryable, user: User, invoiceId: number): Promise<Event[]> {
  await getInvoice(db, user, invoiceId)
  const { rows } = await db.query(
    'SELECT e.id, e.text, e.at, u.name AS author FROM events e JOIN users u ON u.id = e.user_id WHERE e.invoice_id = $1 ORDER BY e.id DESC',
    [invoiceId],
  )
  return rows.map((r) => ({ id: r.id, text: r.text, author: r.author, at: new Date(r.at).toISOString() }))
}

/** Замикає рахунок до кінця транзакції: дві одночасні оплати стають у чергу і не дають переплати. */
async function lockInvoice(q: Queryable, user: User, id: number): Promise<Invoice> {
  await q.query('SELECT id FROM invoices WHERE id = $1 FOR UPDATE', [validId(id)])
  return getInvoice(q, user, id)
}

export type InvoiceInput = { subject: string; amount: string; issuedOn: string; dueOn: string }

function checkInvoice(input: InvoiceInput) {
  const v = {
    subject: text(input.subject, 'За що', 200),
    amount: money(input.amount),
    issuedOn: date(input.issuedOn, 'Дата рахунку'),
    dueOn: date(input.dueOn, 'Оплатити до'),
  }
  if (v.dueOn < v.issuedOn) throw new UserError('Термін оплати не може бути раніше за дату рахунку')
  return v
}

export async function createInvoice(db: Db, user: User, clientId: number, input: InvoiceInput, requestKey: string): Promise<number> {
  const v = checkInvoice(input)
  key(requestKey)
  return db.tx(async (q) => {
    await getClient(q, user, clientId)
    const { rows } = await q.query(
      `INSERT INTO invoices (client_id, subject, amount, issued_on, due_on, request_key) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (request_key) DO NOTHING RETURNING id`,
      [clientId, v.subject, v.amount, v.issuedOn, v.dueOn, requestKey],
    )
    if (!rows[0]) {
      const same = await q.query('SELECT id FROM invoices WHERE request_key = $1 AND client_id = $2', [requestKey, clientId])
      if (!same.rows[0]) throw new UserError('Оновіть сторінку і спробуйте ще раз')
      return same.rows[0].id
    }
    await log(q, rows[0].id, user, `Виставлено рахунок на ${formatMoney(v.amount)}, оплатити до ${formatDate(v.dueOn)}`)
    return rows[0].id
  })
}

export async function updateInvoice(db: Db, user: User, id: number, input: InvoiceInput): Promise<void> {
  const v = checkInvoice(input)
  await db.tx(async (q) => {
    const old = await lockInvoice(q, user, id)
    if (old.stage === 'refund') throw new UserError('Рахунок у поверненні, змінювати його не можна')
    if (v.amount < old.paid) throw new UserError(`За рахунком уже сплачено ${formatMoney(old.paid)}, сума не може бути меншою`)
    const changes = [
      v.subject !== old.subject && `призначення: ${v.subject}`,
      v.amount !== old.amount && `сума ${formatMoney(old.amount)} → ${formatMoney(v.amount)}`,
      v.issuedOn !== old.issuedOn && `дата рахунку ${formatDate(v.issuedOn)}`,
      v.dueOn !== old.dueOn && `оплатити до ${formatDate(v.dueOn)}`,
    ].filter(Boolean)
    if (!changes.length) return
    await q.query('UPDATE invoices SET subject = $2, amount = $3, issued_on = $4, due_on = $5 WHERE id = $1', [id, v.subject, v.amount, v.issuedOn, v.dueOn])
    await log(q, id, user, `Змінено рахунок: ${changes.join(', ')}`)
  })
}

export async function setStage(db: Db, user: User, id: number, stage: Stage): Promise<void> {
  if (!['issued', 'awaiting', 'refund'].includes(stage)) throw new UserError('Невідомий статус')
  if (stage === 'refund') ownerOnly(user, 'Статус «Повернення» ставить лише власник')
  await db.tx(async (q) => {
    const inv = await lockInvoice(q, user, id)
    if (inv.stage === stage) return
    if (inv.stage === 'refund') ownerOnly(user, 'Зняти статус «Повернення» може лише власник')
    if (stage === 'refund' && inv.paid === 0) throw new UserError('За рахунком немає оплат, повертати нічого')
    if (stage !== 'refund' && inv.stage !== 'refund' && inv.paid > 0) throw new UserError('Рахунок уже має оплати, статус рахується сам')
    await q.query('UPDATE invoices SET stage = $2 WHERE id = $1', [id, stage])
    const message =
      stage === 'refund'
        ? `Статус «Повернення», сума до повернення ${formatMoney(inv.paid)}`
        : inv.stage === 'refund'
          ? 'Статус «Повернення» знято'
          : `Статус «${stage === 'awaiting' ? 'Очікуємо' : 'Виставлено'}»`
    await log(q, id, user, message)
  })
}

// ---------- Оплати ----------

export type PaymentInput = { amount: string; paidOn: string; note: string }

export async function addPayment(db: Db, user: User, invoiceId: number, input: PaymentInput, requestKey: string): Promise<void> {
  const amount = money(input.amount)
  const paidOn = date(input.paidOn, 'Дата оплати')
  const note = text(input.note, 'Примітка', 200, false)
  key(requestKey)
  if (paidOn > today()) throw new UserError('Дата оплати не може бути в майбутньому')
  await db.tx(async (q) => {
    const inv = await lockInvoice(q, user, invoiceId)
    // Повторне надсилання тієї самої форми (подвійний клік, поганий зв'язок) другу оплату не створює.
    const same = await q.query('SELECT 1 FROM payments WHERE request_key = $1 AND invoice_id = $2', [requestKey, invoiceId])
    if (same.rows[0]) return
    if (inv.stage === 'refund') throw new UserError('Рахунок у поверненні, оплату внести не можна')
    if (inv.balance === 0) throw new UserError('Рахунок уже оплачено повністю')
    if (amount > inv.balance) throw new UserError(`Залишок за рахунком ${formatMoney(inv.balance)}, більше внести не можна`)
    await q.query('INSERT INTO payments (invoice_id, amount, paid_on, note, created_by, request_key) VALUES ($1, $2, $3, $4, $5, $6)', [
      invoiceId, amount, paidOn, note, user.id, requestKey,
    ])
    const rest = inv.balance - amount
    await log(q, invoiceId, user, `Оплата ${formatMoney(amount)}, ${rest ? `залишок ${formatMoney(rest)}` : 'рахунок закрито'}`)
  })
}

export async function voidPayment(db: Db, user: User, invoiceId: number, paymentId: number): Promise<void> {
  validId(paymentId)
  await db.tx(async (q) => {
    const inv = await lockInvoice(q, user, invoiceId)
    if (inv.stage === 'refund') throw new UserError('Рахунок у поверненні, оплату скасувати не можна')
    const { rows } = await q.query(
      'UPDATE payments SET voided_at = now(), voided_by = $3 WHERE id = $1 AND invoice_id = $2 AND voided_at IS NULL RETURNING amount',
      [paymentId, invoiceId, user.id],
    )
    if (!rows[0]) throw new UserError('Оплату вже скасовано або її немає')
    await log(q, invoiceId, user, `Скасовано оплату ${formatMoney(Number(rows[0].amount))}`)
  })
}

// ---------- Хто не оплатив ----------

export type Debtor = { clientId: number; clientName: string; clientPhone: string; managerName: string; balance: number; overdue: number; invoices: Invoice[] }

export async function listDebtors(db: Queryable, user: User, filter: { managerId?: number; overdueOnly?: boolean } = {}): Promise<Debtor[]> {
  const unpaid = (await listInvoices(db, user, { managerId: filter.managerId })).filter((i) => i.balance > 0 && (!filter.overdueOnly || i.overdue > 0))
  const byClient = new Map<number, Debtor>()
  for (const i of unpaid) {
    const d = byClient.get(i.clientId) ?? {
      clientId: i.clientId, clientName: i.clientName, clientPhone: i.clientPhone, managerName: i.managerName, balance: 0, overdue: 0, invoices: [],
    }
    d.balance += i.balance
    d.overdue = Math.max(d.overdue, i.overdue)
    d.invoices.push(i)
    byClient.set(i.clientId, d)
  }
  const debtors = [...byClient.values()]
  for (const d of debtors) d.invoices.sort((a, b) => a.dueOn.localeCompare(b.dueOn))
  return debtors.sort((a, b) => b.overdue - a.overdue || b.balance - a.balance)
}
