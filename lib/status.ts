import { daysBetween } from './dates.ts'

export type Stage = 'issued' | 'awaiting' | 'refund'
export type Status = 'issued' | 'awaiting' | 'partial' | 'paid' | 'refund'

export const STATUS_LABEL: Record<Status, string> = {
  issued: 'Виставлено',
  awaiting: 'Очікуємо',
  partial: 'Частково оплачено',
  paid: 'Оплачено',
  refund: 'Повернення',
}

/** Статус з оплат: руками «оплачено» не поставити, тож він не розійдеться із залишком. */
export function statusOf(stage: Stage, amount: number, paid: number): Status {
  if (stage === 'refund') return 'refund'
  if (paid >= amount) return 'paid'
  if (paid > 0) return 'partial'
  return stage
}

export const balanceOf = (stage: Stage, amount: number, paid: number) => (stage === 'refund' ? 0 : amount - paid)

export const overdueDays = (dueOn: string, balance: number, now: string) => (balance > 0 ? Math.max(0, daysBetween(dueOn, now)) : 0)
