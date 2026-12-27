/** Створює таблиці й тестові дані. Порожню базу наповнює, заповнену не чіпає, хіба з --reset. */
import { randomBytes, randomUUID } from 'node:crypto'
import { hashPassword } from '../lib/auth.ts'
import * as crm from '../lib/crm.ts'
import { addDays, today } from '../lib/dates.ts'
import { openDb } from '../lib/db.ts'
import { migrate } from '../lib/migrate.ts'

const need = (name: string) => process.env[name] || (() => { throw new Error(`Задайте ${name} у .env.local`) })()
const ownerPassword = need('SEED_OWNER_PASSWORD')
const managerPassword = need('SEED_MANAGER_PASSWORD')

const db = await openDb()
if (process.argv.includes('--reset')) await db.exec('DROP TABLE IF EXISTS events, payments, invoices, clients, login_failures, sessions, users')
await migrate(db)
if ((await db.query('SELECT 1 FROM users LIMIT 1')).rows[0]) {
  console.log('У базі вже є дані, нічого не змінено. Почати з нуля: npm run seed -- --reset')
  await db.close()
  process.exit(0)
}

async function user(login: string, name: string, role: crm.User['role'], password: string): Promise<crm.User> {
  const { rows } = await db.query('INSERT INTO users (login, name, role, password_hash) VALUES ($1, $2, $3, $4) RETURNING id', [login, name, role, await hashPassword(password)])
  return { id: rows[0].id, login, name, role }
}
const owner = await user('owner', 'Марина Власенко', 'owner', ownerPassword)
const olha = await user('manager', 'Ольга Литвин', 'manager', managerPassword)
// Другий менеджер потрібен, щоб було видно, що ролі розділено. Входу в нього немає.
const taras = await user('manager2', 'Тарас Гнатюк', 'manager', randomBytes(24).toString('hex'))

const now = today()
type Seed = { subject: string; amount: string; issued: number; due: number; awaiting?: boolean; refund?: boolean; pays?: [string, number, string?][] }
async function client(manager: crm.User, name: string, phone: string, invoices: Seed[]) {
  const id = await crm.createClient(db, manager, { name, phone })
  for (const s of invoices) {
    const inv = await crm.createInvoice(db, manager, id, { subject: s.subject, amount: s.amount, issuedOn: addDays(now, s.issued), dueOn: addDays(now, s.due) }, randomUUID())
    if (s.awaiting) await crm.setStage(db, manager, inv, 'awaiting')
    for (const [amount, on, note = ''] of s.pays ?? []) await crm.addPayment(db, manager, inv, { amount, paidOn: addDays(now, on), note }, randomUUID())
    if (s.refund) await crm.setStage(db, owner, inv, 'refund')
  }
}

await client(olha, 'Кав\'ярня «Ранок»', '+380 00 000 00 01', [
  { subject: 'Барна стійка', amount: '48000', issued: -52, due: -38, pays: [['15000', -50, 'аванс'], ['10000', -30]] },
  { subject: 'Полиці для зерна', amount: '7400', issued: -9, due: 5, awaiting: true },
])
await client(olha, 'Студія «Лінія»', '+380 00 000 00 02', [{ subject: 'Робочі столи, 6 шт.', amount: '63500,50', issued: -20, due: -6, awaiting: true }])
await client(olha, 'ФОП Савчук', '+380 00 000 00 03', [{ subject: 'Шафа-купе', amount: '32800', issued: -40, due: -26, pays: [['16400', -40, 'аванс'], ['16400', -28]] }])
await client(olha, 'Готель «Затишок»', '+380 00 000 00 04', [{ subject: 'Тумби у номери, 12 шт.', amount: '54000', issued: -2, due: 12 }])
await client(taras, 'Клініка «Добродар»', '+380 00 000 00 05', [
  { subject: 'Рецепція', amount: '91200', issued: -35, due: -17, pays: [['45600', -34, 'аванс']] },
  { subject: 'Лавки у коридор', amount: '18600', issued: -3, due: 11 },
])
await client(taras, 'Школа «Перлина»', '+380 00 000 00 06', [{ subject: 'Парти, 15 шт.', amount: '67500', issued: -30, due: -16, refund: true, pays: [['20000', -29, 'аванс']] }])
await client(taras, 'Пекарня «Хлібна»', '+380 00 000 00 07', [{ subject: 'Стелажі', amount: '22350', issued: -12, due: -1, awaiting: true }])

await db.close()
console.log('Готово: 3 користувачі, 7 клієнтів, 9 рахунків')
