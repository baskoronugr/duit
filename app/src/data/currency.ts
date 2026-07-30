export type CurrencyCode = 'IDR' | 'USD' | 'JPY' | 'SGD' | 'CNY'

interface CurrencyMeta {
  symbol: string
  decimals: number
  symbolPosition: 'prefix'
}

const CURRENCIES: Record<CurrencyCode, CurrencyMeta> = {
  IDR: { symbol: 'Rp', decimals: 0, symbolPosition: 'prefix' },
  USD: { symbol: '$', decimals: 2, symbolPosition: 'prefix' },
  JPY: { symbol: '¥', decimals: 0, symbolPosition: 'prefix' },
  SGD: { symbol: 'S$', decimals: 2, symbolPosition: 'prefix' },
  CNY: { symbol: '¥', decimals: 2, symbolPosition: 'prefix' },
}

/** Formats a number with dot thousand separators, comma decimals — Indonesian-style grouping used across the app regardless of currency. */
function groupNumber(value: number, decimals: number): string {
  const fixed = Math.abs(value).toFixed(decimals)
  const [intPart, decPart] = fixed.split('.')
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return decPart ? `${grouped},${decPart}` : grouped
}

export function formatAmount(value: number, currency: CurrencyCode): string {
  const meta = CURRENCIES[currency]
  const sign = value < 0 ? '-' : ''
  return `${sign}${meta.symbol} ${groupNumber(value, meta.decimals)}`
}

export function currencyTag(currency: CurrencyCode): string {
  return currency
}

/**
 * Parses shorthand amount entry like "45k" -> 45000, "1.2m" -> 1200000, rounded to `currency`'s
 * actual decimal precision (0 for IDR/JPY, 2 for USD/SGD/CNY) rather than always collapsing to a
 * whole number. Defaults to IDR so every existing whole-number-only caller (transaction/goal/
 * budget amounts, all IDR- or already-whole-shaped) is unaffected; a manual holding-price override
 * priced in USD/SGD/CNY (see Investments.tsx) is the one caller that needs to pass its real
 * currency so a $12.40 gold price doesn't round down to $12.
 */
export function parseShorthandAmount(input: string, currency: CurrencyCode = 'IDR'): number | null {
  const trimmed = input.trim().toLowerCase().replace(/,/g, '.')
  const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*(k|m)?$/)
  if (!match) return null
  const [, numStr, suffix] = match
  const num = parseFloat(numStr)
  const multiplier = suffix === 'k' ? 1_000 : suffix === 'm' ? 1_000_000 : 1
  const factor = 10 ** CURRENCIES[currency].decimals
  return Math.round(num * multiplier * factor) / factor
}

/** Sane bounds for an "IDR per 1 unit" FX rate — comfortably outside the current app currencies'
 *  ranges (JPY ~100, CNY ~2,200, SGD ~12,000, USD ~16,000) in both directions, so a genuine rate
 *  is always accepted while a parsing slip (or fat-fingered typo) that's off by ~1000x is rejected
 *  rather than silently corrupting every FX-derived figure in the app (see I7). */
export const MIN_PLAUSIBLE_FX_RATE = 50
export const MAX_PLAUSIBLE_FX_RATE = 100_000

/**
 * Parses an FX rate the way the app actually DISPLAYS one — Indonesian-style grouping, e.g.
 * `formatAmount(16_250, 'IDR')` renders "Rp 16.250", where the `.` groups thousands rather than
 * marking a decimal. `parseShorthandAmount` gets this wrong for FX entry (it treats `.` as a
 * decimal point, so re-typing "16.250" back yields 16) — it's the right parser for its own use
 * case ("45k"/"1.2m" transaction-amount shorthand) but the wrong one here, so this is a separate,
 * dedicated function rather than a shared one bent to fit both.
 *
 * Accepts plain digits ("16250"), dot-grouped ("16.250") or comma-grouped ("16,250") input — every
 * group after the first must be exactly 3 digits, so an ambiguous "16.25" (a real decimal, not a
 * thousands group) is rejected rather than guessed at. Also rejects anything outside
 * [MIN_PLAUSIBLE_FX_RATE, MAX_PLAUSIBLE_FX_RATE] as implausible for this app's currencies.
 */
export function parseFxRateInput(input: string): number | null {
  const trimmed = input.trim()
  if (!/^\d+$|^\d{1,3}(?:\.\d{3})+$|^\d{1,3}(?:,\d{3})+$/.test(trimmed)) return null
  const value = Number(trimmed.replace(/[.,]/g, ''))
  if (!Number.isFinite(value)) return null
  if (value < MIN_PLAUSIBLE_FX_RATE || value > MAX_PLAUSIBLE_FX_RATE) return null
  return value
}
