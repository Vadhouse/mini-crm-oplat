'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import * as crm from '../lib/crm.ts'
import { login, logout } from '../lib/auth.ts'
import { getDb, type Db } from '../lib/db.ts'
import { dropToken, readToken, requireUser, saveToken } from '../lib/session.ts'
import type { Stage } from '../lib/status.ts'

export type Result = { error: string } | { ok: true }

const str = (f: FormData, name: string) => {
  const v = f.get(name)
  return typeof v === 'string' ? v : ''
}
const num = (f: FormData, name: string) => Number(str(f, name) || NaN)

/** Правила і доступ перевіряє lib/crm.ts, тут лише читаємо форму й показуємо помилку. */
async function run(fn: (db: Db, user: crm.User) => Promise<string | void>): Promise<Result> {
  const user = await requireUser()
  let next: string | void
  try {
    next = await fn(await getDb(), user)
  } catch (e) {
    if (e instanceof crm.UserError) return { error: e.message }
    console.error(e)
    return { error: 'Не вдалося зберегти. Спробуйте ще раз' }
  }
  revalidatePath('/', 'layout')
  if (next) redirect(next)
  return { ok: true }
}

const invoiceInput = (f: FormData): crm.InvoiceInput => ({
  subject: str(f, 'subject'), amount: str(f, 'amount'), issuedOn: str(f, 'issuedOn'), dueOn: str(f, 'dueOn'),
})
const clientInput = (f: FormData): crm.ClientInput => ({ name: str(f, 'name'), phone: str(f, 'phone'), managerId: num(f, 'managerId') })

export async function loginAction(f: FormData): Promise<Result> {
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0].trim() ?? 'local'
  try {
    await saveToken(await login(await getDb(), str(f, 'login'), str(f, 'password'), ip))
  } catch (e) {
    if (e instanceof crm.UserError) return { error: e.message }
    console.error(e)
    return { error: 'Не вдалося увійти. Спробуйте ще раз' }
  }
  redirect('/')
}

export async function logoutAction() {
  const token = await readToken()
  if (token) await logout(await getDb(), token)
  await dropToken()
  redirect('/login')
}

export const createClientAction = async (f: FormData) => run(async (db, u) => `/clients/${await crm.createClient(db, u, clientInput(f))}`)

export const updateClientAction = async (f: FormData) => run((db, u) => crm.updateClient(db, u, num(f, 'id'), clientInput(f)))

export const createInvoiceAction = async (f: FormData) =>
  run(async (db, u) => {
    if (!str(f, 'clientId')) throw new crm.UserError('Оберіть клієнта')
    return `/invoices/${await crm.createInvoice(db, u, num(f, 'clientId'), invoiceInput(f), str(f, 'requestKey'))}`
  })

export const updateInvoiceAction = async (f: FormData) => run((db, u) => crm.updateInvoice(db, u, num(f, 'id'), invoiceInput(f)))

export const setStageAction = async (f: FormData) => run((db, u) => crm.setStage(db, u, num(f, 'id'), str(f, 'stage') as Stage))

export const addPaymentAction = async (f: FormData) =>
  run((db, u) =>
    crm.addPayment(db, u, num(f, 'id'), { amount: str(f, 'amount'), paidOn: str(f, 'paidOn'), note: str(f, 'note') }, str(f, 'requestKey')))

export const voidPaymentAction = async (f: FormData) => run((db, u) => crm.voidPayment(db, u, num(f, 'id'), num(f, 'paymentId')))
