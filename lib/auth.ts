import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { Db, Queryable } from './db.ts'
import { UserError, type User } from './crm.ts'

const derive = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>
export const SESSION_DAYS = 14
const MAX_FAILURES = 10
const WINDOW = "interval '10 minutes'"

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${(await derive(password, salt, 32)).toString('hex')}`
}

async function verify(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(':')
  return timingSafeEqual(await derive(password, Buffer.from(salt, 'hex'), 32), Buffer.from(hash, 'hex'))
}

// Для неіснуючого логіна рахуємо такий самий хеш, щоб час відповіді не видавав, чи є користувач.
const DUMMY = `${'0'.repeat(32)}:${'0'.repeat(64)}`
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export async function login(db: Db, loginName: string, password: string, ip: string): Promise<string> {
  const name = loginName.trim().toLowerCase().slice(0, 60)
  const key = sha(`${name}|${ip}`)
  const fails = await db.query(`SELECT count(*)::int AS n FROM login_failures WHERE key = $1 AND at > now() - ${WINDOW}`, [key])
  if (fails.rows[0].n >= MAX_FAILURES) throw new UserError('Забагато спроб. Спробуйте за 10 хвилин')

  const { rows } = await db.query('SELECT id, password_hash FROM users WHERE login = $1', [name])
  const ok = await verify(password.slice(0, 200), rows[0]?.password_hash ?? DUMMY)
  if (!ok || !rows[0]) {
    await db.query('INSERT INTO login_failures (key) VALUES ($1)', [key])
    throw new UserError('Неправильний логін або пароль')
  }
  await db.query(`DELETE FROM login_failures WHERE key = $1 OR at < now() - ${WINDOW}`, [key])
  await db.query('DELETE FROM sessions WHERE expires_at < now()')
  const token = randomBytes(32).toString('base64url')
  // У базі лише хеш: витік таблиці не дає готових сесій.
  await db.query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`, [sha(token), rows[0].id])
  return token
}

export async function userByToken(db: Queryable, token: string | undefined): Promise<User | null> {
  if (!token) return null
  const { rows } = await db.query(
    'SELECT u.id, u.login, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()',
    [sha(token)],
  )
  const r = rows[0]
  return r ? { id: r.id, login: r.login, name: r.name, role: r.role } : null
}

export const logout = (db: Queryable, token: string) => db.query('DELETE FROM sessions WHERE token_hash = $1', [sha(token)])
