export const MAX_AMOUNT = 100_000_000_00 // 100 млн грн у копійках

/** «12 500,50» -> 1250050 копійок. Повертає null, якщо це не сума. */
export function parseMoney(input: string): number | null {
  const s = input.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(s)) return null
  const [whole, cents = ''] = s.split('.')
  const value = Number(whole) * 100 + Number(cents.padEnd(2, '0'))
  return value > 0 && value <= MAX_AMOUNT ? value : null
}

export function formatMoney(kopiykas: number): string {
  const whole = Math.floor(kopiykas / 100).toString().replace(/\B(?=(\d{3})+$)/g, '\u00a0')
  const cents = kopiykas % 100
  return `${whole}${cents ? ',' + String(cents).padStart(2, '0') : ''}\u00a0грн`
}

/** Для поля вводу: 1250050 -> «12500,50». */
export const moneyInput = (k: number) => String(Math.floor(k / 100)) + (k % 100 ? ',' + String(k % 100).padStart(2, '0') : '')
