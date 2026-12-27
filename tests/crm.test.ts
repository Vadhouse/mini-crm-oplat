import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import * as crm from '../lib/crm.ts'
import { hashPassword, login, logout, userByToken } from '../lib/auth.ts'
import { addDays, daysBetween, isDate, plural, today } from '../lib/dates.ts'
import { openPglite, type Db } from '../lib/db.ts'
import { migrate } from '../lib/migrate.ts'
import { formatMoney, parseMoney } from '../lib/money.ts'

let db: Db
let owner: crm.User, anna: crm.User, ihor: crm.User
const now = today()
const refuses = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e) => e instanceof crm.UserError && re.test(e.message))

async function user(login: string, role: 'owner' | 'manager'): Promise<crm.User> {
  const { rows } = await db.query('INSERT INTO users (login, name, role, password_hash) VALUES ($1, $1, $2, $3) RETURNING id', [login, role, await hashPassword('pass-' + login)])
  return { id: rows[0].id, login, name: login, role }
}
const client = (u: crm.User, name = 'Клієнт') => crm.createClient(db, u, { name, phone: '', managerId: anna.id })
const invoice = async (u: crm.User, amount = '1000', dueOn = addDays(now, 7), clientId?: number) =>
  crm.createInvoice(db, u, clientId ?? (await client(u)), { subject: 'Послуги', amount, issuedOn: addDays(now, -120), dueOn }, randomUUID())
const pay = (u: crm.User, id: number, amount: string, key: string = randomUUID()) => crm.addPayment(db, u, id, { amount, paidOn: now, note: '' }, key)

before(async () => {
  db = await openPglite()
  await migrate(db)
  owner = await user('owner', 'owner')
  anna = await user('anna', 'manager')
  ihor = await user('ihor', 'manager')
})
after(() => db.close())

test('суми: розбір і показ без похибок', () => {
  assert.equal(parseMoney('12 500,50'), 1250050)
  assert.equal(parseMoney('0.1'), 10)
  for (const bad of ['', '0', '-5', '1,234', 'abc', '1e5', '99999999999']) assert.equal(parseMoney(bad), null, bad)
  assert.equal(formatMoney(123456705), '1\u00a0234\u00a0567,05\u00a0грн')
})

test('дати: київський день, дні, відмінки', () => {
  assert.equal(today(new Date('2026-12-27T22:30:00Z')), '2026-12-28')
  assert.equal(daysBetween('2026-12-30', '2027-01-02'), 3)
  assert.equal(isDate('2026-02-30'), false)
  assert.deepEqual([1, 2, 5, 11, 21, 112].map((n) => plural(n, 'день', 'дні', 'днів')), ['1 день', '2 дні', '5 днів', '11 днів', '21 день', '112 днів'])
})

test('кілька часткових оплат: залишок і статус рахуються самі', async () => {
  const id = await invoice(anna, '1000,30')
  assert.equal((await crm.getInvoice(db, anna, id)).status, 'issued')
  await crm.setStage(db, anna, id, 'awaiting')
  assert.equal((await crm.getInvoice(db, anna, id)).status, 'awaiting')
  await pay(anna, id, '300,10')
  await pay(anna, id, '200,10')
  let i = await crm.getInvoice(db, anna, id)
  assert.deepEqual([i.status, i.paid, i.balance], ['partial', 50020, 50010])
  await pay(anna, id, '500,10')
  i = await crm.getInvoice(db, anna, id)
  assert.deepEqual([i.status, i.balance], ['paid', 0])
  await refuses(pay(anna, id, '1'), /уже оплачено/)
})

test('переплата, майбутня дата і повтор форми не проходять', async () => {
  const id = await invoice(anna)
  await refuses(pay(anna, id, '1000,01'), /Залишок/)
  await refuses(crm.addPayment(db, anna, id, { amount: '1', paidOn: addDays(now, 1), note: '' }, randomUUID()), /майбутньому/)
  const key = randomUUID()
  await pay(anna, id, '400', key)
  await pay(anna, id, '400', key)
  assert.equal((await crm.getInvoice(db, anna, id)).paid, 40000)
  const results = await Promise.allSettled([pay(anna, id, '600'), pay(anna, id, '600')])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal((await crm.getInvoice(db, anna, id)).balance, 0)
})

test('скасована оплата повертає залишок і лишається в історії', async () => {
  const id = await invoice(anna)
  await pay(anna, id, '1000')
  const [p] = await crm.listPayments(db, anna, id)
  await crm.voidPayment(db, anna, id, p.id)
  assert.equal((await crm.getInvoice(db, anna, id)).balance, 100000)
  assert.equal((await crm.listPayments(db, anna, id))[0].voidedBy, 'anna')
  await refuses(crm.voidPayment(db, anna, id, p.id), /вже скасовано/)
})

test('менеджер не бачить і не змінює чужого, власник бачить усе', async () => {
  const c = await client(anna, 'Клієнт Анни')
  const id = await invoice(anna, '1000', addDays(now, -5), c)
  await pay(anna, id, '100')
  const [p] = await crm.listPayments(db, anna, id)
  const input = { subject: 'x', amount: '1', issuedOn: now, dueOn: now }
  for (const attempt of [
    crm.getClient(db, ihor, c),
    crm.updateClient(db, ihor, c, { name: 'моє', phone: '' }),
    crm.createInvoice(db, ihor, c, input, randomUUID()),
    crm.getInvoice(db, ihor, id),
    crm.updateInvoice(db, ihor, id, input),
    crm.setStage(db, ihor, id, 'awaiting'),
    crm.listPayments(db, ihor, id),
    crm.listEvents(db, ihor, id),
    pay(ihor, id, '1'),
    crm.voidPayment(db, ihor, id, p.id),
  ]) await refuses(attempt, /не знайдено/)
  assert.equal((await crm.listClients(db, ihor)).length, 0)
  assert.equal((await crm.listInvoices(db, ihor, { managerId: anna.id })).length, 0)
  assert.equal((await crm.listDebtors(db, ihor, { managerId: anna.id })).length, 0)
  assert.ok((await crm.listClients(db, owner)).some((x) => x.id === c))
  assert.equal((await crm.getInvoice(db, owner, id)).balance, 90000)
})

test('менеджер не може записати клієнта на іншого, власник передає клієнта', async () => {
  const c = await crm.createClient(db, ihor, { name: 'Мій', phone: '+380 (00) 000-00-00', managerId: anna.id })
  assert.equal((await crm.getClient(db, ihor, c)).managerId, ihor.id)
  await crm.updateClient(db, owner, c, { name: 'Мій', phone: '', managerId: anna.id })
  await refuses(crm.getClient(db, ihor, c), /не знайдено/)
  await refuses(crm.updateClient(db, owner, c, { name: 'Мій', phone: '', managerId: owner.id }), /Оберіть менеджера/)
})

test('«повернення» ставить і знімає лише власник', async () => {
  const id = await invoice(anna, '1000', addDays(now, -3))
  await refuses(crm.setStage(db, owner, id, 'refund'), /немає оплат/)
  await pay(anna, id, '250')
  await refuses(crm.setStage(db, anna, id, 'refund'), /лише власник/)
  await crm.setStage(db, owner, id, 'refund')
  const i = await crm.getInvoice(db, anna, id)
  assert.deepEqual([i.status, i.balance, i.overdue], ['refund', 0, 0])
  await refuses(crm.setStage(db, anna, id, 'issued'), /лише власник/)
  await refuses(pay(anna, id, '1'), /поверненні/)
  await crm.setStage(db, owner, id, 'issued')
  assert.equal((await crm.getInvoice(db, anna, id)).status, 'partial')
})

test('суму рахунку не можна зробити меншою за сплачене', async () => {
  const id = await invoice(anna)
  await pay(anna, id, '700')
  const base = { subject: 'Послуги', issuedOn: now, dueOn: now }
  await refuses(crm.updateInvoice(db, anna, id, { ...base, amount: '699' }), /уже сплачено/)
  await crm.updateInvoice(db, anna, id, { ...base, amount: '700' })
  assert.equal((await crm.getInvoice(db, anna, id)).status, 'paid')
  await refuses(crm.updateInvoice(db, anna, id, { ...base, amount: '800', dueOn: addDays(now, -1) }), /раніше/)
})

test('хто не оплатив: борг, дні прострочки, порядок, фільтри', async () => {
  const c = await client(ihor, 'Боржник Ігоря')
  await invoice(ihor, '500', addDays(now, -40), c)
  const part = await invoice(ihor, '300', addDays(now, -10), c)
  await pay(ihor, part, '100')
  await invoice(ihor, '50', now, c)
  const paid = await invoice(ihor, '900', addDays(now, -90), c)
  await pay(ihor, paid, '900')
  const [d, ...rest] = await crm.listDebtors(db, owner, { managerId: ihor.id })
  assert.equal(rest.length, 0)
  assert.deepEqual([d.clientName, d.balance, d.overdue, d.invoices.length], ['Боржник Ігоря', 75000, 40, 3])
  assert.equal((await crm.listDebtors(db, ihor, { overdueOnly: true }))[0].invoices.length, 2) // строк «сьогодні» ще не прострочено
  const all = await crm.listDebtors(db, owner)
  assert.deepEqual(all.map((x) => x.overdue), all.map((x) => x.overdue).sort((a, b) => b - a))
})

test('вхід: пароль, сесія, вихід, обмеження спроб', async () => {
  const token = await login(db, ' Anna ', 'pass-anna', '1.1.1.1')
  assert.equal((await userByToken(db, token))?.role, 'manager')
  await logout(db, token)
  assert.equal(await userByToken(db, token), null)
  assert.equal(await userByToken(db, 'вигаданий'), null)
  await refuses(login(db, 'nobody', 'x', '1.1.1.1'), /Неправильний/)
  for (let i = 0; i < 10; i++) await refuses(login(db, 'anna', 'ні', '2.2.2.2'), /Неправильний/)
  await refuses(login(db, 'anna', 'pass-anna', '2.2.2.2'), /Забагато/)
  await login(db, 'anna', 'pass-anna', '3.3.3.3')
})

test('дивний ввід дає зрозумілу помилку, а не збій', async () => {
  for (const id of [NaN, -1, 1.5, 1e12]) await refuses(crm.getInvoice(db, owner, id), /не знайдено/)
  await refuses(crm.createClient(db, anna, { name: '   ', phone: '' }), /Назва/)
  await refuses(crm.createClient(db, anna, { name: 'x', phone: 'abc' }), /телефон/)
  await refuses(pay(anna, await invoice(anna), '10', 'не-ключ'), /Оновіть/)
})
