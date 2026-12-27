import { mkdirSync } from 'node:fs'
import path from 'node:path'

export type Row = Record<string, any>
export interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: Row[] }>
}
export interface Db extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>
  exec(sql: string): Promise<void>
  close(): Promise<void>
}

export async function openPglite(dir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite')
  if (dir) mkdirSync(path.dirname(dir), { recursive: true })
  const pg = await PGlite.create(dir)
  return {
    query: (sql, params) => pg.query<Row>(sql, params as any[]),
    tx: (fn) => pg.transaction((t) => fn({ query: (sql, params) => t.query<Row>(sql, params as any[]) })) as Promise<any>,
    exec: async (sql) => void (await pg.exec(sql)),
    close: () => pg.close(),
  }
}

export async function openPostgres(url: string): Promise<Db> {
  const { default: pg } = await import('pg')
  const pool = new pg.Pool({ connectionString: url, max: 5 })
  return {
    query: (sql, params) => pool.query(sql, params as any[]),
    async tx(fn) {
      const c = await pool.connect()
      try {
        await c.query('BEGIN')
        const result = await fn({ query: (sql, params) => c.query(sql, params as any[]) })
        await c.query('COMMIT')
        return result
      } catch (e) {
        await c.query('ROLLBACK').catch(() => {})
        throw e
      } finally {
        c.release()
      }
    },
    exec: async (sql) => void (await pool.query(sql)),
    close: () => pool.end(),
  }
}

export function openDb(): Promise<Db> {
  const url = process.env.DATABASE_URL
  if (url) return openPostgres(url)
  if (process.env.VERCEL) throw new Error('Не задано DATABASE_URL')
  return openPglite(path.join(/*turbopackIgnore: true*/ process.cwd(), '.data', 'pg'))
}

// Одне з'єднання на процес, навіть коли Next перезавантажує модулі під час розробки.
const store = globalThis as { __crmDb?: Promise<Db> }
export const getDb = () => (store.__crmDb ??= openDb())
