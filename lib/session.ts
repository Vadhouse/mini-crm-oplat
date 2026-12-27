import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { SESSION_DAYS, userByToken } from './auth.ts'
import type { User } from './crm.ts'
import { getDb } from './db.ts'

const COOKIE = 'crm_session'

export const readToken = async () => (await cookies()).get(COOKIE)?.value

export const currentUser = cache(async (): Promise<User | null> => userByToken(await getDb(), await readToken()))

export async function requireUser(): Promise<User> {
  return (await currentUser()) ?? redirect('/login')
}

export async function saveToken(token: string) {
  ;(await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && !!process.env.VERCEL,
    path: '/',
    maxAge: SESSION_DAYS * 86_400,
  })
}

export const dropToken = async () => (await cookies()).delete(COOKIE)
