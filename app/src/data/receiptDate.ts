const RECEIPT_DATE_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/** True only if year/month/day form a real calendar date (rejects e.g. 31 Feb, 29 Feb on a non-leap year). */
function isValidYmd(year: number, month: number, day: number): boolean {
  if (![year, month, day].every(Number.isInteger)) return false
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const d = new Date(year, month - 1, day)
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day
}

/** Formats a date the same way the receipt-scan "Date" field displays it, e.g. "26 Jul 2026 · 21:47". */
export function formatReceiptDate(d: Date): string {
  const day = d.getDate()
  const month = d.toLocaleDateString('en-GB', { month: 'short' })
  const year = d.getFullYear()
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${day} ${month} ${year} · ${hh}:${mm}`
}

/**
 * Parses the editable "Date" field back into a canonical `YYYY-MM-DD` transaction date, or
 * `null` if the text isn't a valid date. Accepts the field's own display format (the output of
 * `formatReceiptDate`, e.g. "26 Jul 2026 · 21:47") as well as a plain ISO date (e.g.
 * "2026-07-26"), since a user editing the field may retype it either way.
 */
export function parseReceiptDate(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) {
    const [, y, m, day] = iso
    const year = Number(y)
    const month = Number(m)
    const dayNum = Number(day)
    return isValidYmd(year, month, dayNum) ? `${y}-${m}-${day}` : null
  }

  const long = trimmed.match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\s+(\d{4})/)
  if (long) {
    const [, dayStr, monStr, yearStr] = long
    const monthIndex = RECEIPT_DATE_MONTHS.indexOf(monStr.toLowerCase())
    if (monthIndex === -1) return null
    const day = Number(dayStr)
    const year = Number(yearStr)
    return isValidYmd(year, monthIndex + 1, day) ? `${year}-${pad2(monthIndex + 1)}-${pad2(day)}` : null
  }

  return null
}
