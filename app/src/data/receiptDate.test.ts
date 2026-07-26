import { describe, it, expect } from 'vitest'
import { parseReceiptDate, formatReceiptDate } from './receiptDate'

describe('parseReceiptDate', () => {
  it('parses the field-display format produced by formatReceiptDate', () => {
    expect(parseReceiptDate('26 Jul 2026 · 21:47')).toBe('2026-07-26')
  })

  it('round-trips whatever formatReceiptDate produces for "now"', () => {
    const now = new Date(2026, 6, 26, 21, 47)
    expect(parseReceiptDate(formatReceiptDate(now))).toBe('2026-07-26')
  })

  it('parses a single-digit day with the display format', () => {
    expect(parseReceiptDate('3 Jan 2026 · 09:05')).toBe('2026-01-03')
  })

  it('is case-insensitive on the month abbreviation', () => {
    expect(parseReceiptDate('3 jan 2026')).toBe('2026-01-03')
    expect(parseReceiptDate('3 JAN 2026')).toBe('2026-01-03')
  })

  it('parses a plain ISO date', () => {
    expect(parseReceiptDate('2026-07-23')).toBe('2026-07-23')
  })

  it('parses an ISO date with a trailing time component', () => {
    expect(parseReceiptDate('2026-07-23T10:00:00')).toBe('2026-07-23')
  })

  it('rejects an empty or whitespace-only value', () => {
    expect(parseReceiptDate('')).toBeNull()
    expect(parseReceiptDate('   ')).toBeNull()
  })

  it('rejects unparseable text', () => {
    expect(parseReceiptDate('banana')).toBeNull()
    expect(parseReceiptDate('yesterday')).toBeNull()
  })

  it('rejects a calendar-invalid date (Feb 31)', () => {
    expect(parseReceiptDate('31 Feb 2026')).toBeNull()
  })

  it('rejects Feb 29 on a non-leap year but accepts it on a leap year', () => {
    expect(parseReceiptDate('29 Feb 2026')).toBeNull()
    expect(parseReceiptDate('29 Feb 2028')).toBe('2028-02-29')
  })

  it('rejects an unknown month abbreviation', () => {
    expect(parseReceiptDate('26 Xyz 2026')).toBeNull()
  })
})
