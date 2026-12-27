import { readFileSync } from 'node:fs'
import type { Db } from './db.ts'

export const migrate = (db: Db) => db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
