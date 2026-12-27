import { notFound } from 'next/navigation'
import { UserError } from './crm.ts'

/** Чужий або неіснуючий запис показуємо як «не знайдено». */
export const found = <T>(p: Promise<T>): Promise<T> =>
  p.catch((e) => {
    if (e instanceof UserError) notFound()
    throw e
  })
