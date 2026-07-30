import { describe, it, expect } from 'vitest'
import { parseFxRateInput, parseShorthandAmount, MIN_PLAUSIBLE_FX_RATE, MAX_PLAUSIBLE_FX_RATE } from './currency'

// I7 — the app displays FX rates with Indonesian-style grouping (a `.` groups thousands, e.g.
// "Rp 16.250"), but the old FX-override parser (`parseShorthandAmount`) treats `.` as a decimal
// point — typing the displayed rate straight back in collapsed it ~1000x. `parseFxRateInput` is
// the dedicated parser for this one field; `parseShorthandAmount` keeps its "45k"/"1.2m" shorthand
// behaviour for transaction-amount entry elsewhere, untouched.
describe('parseFxRateInput', () => {
  it('parses a dot-grouped rate exactly as it is displayed on screen', () => {
    expect(parseFxRateInput('16.250')).toBe(16_250)
  })

  it('parses plain digits with no grouping', () => {
    expect(parseFxRateInput('16250')).toBe(16_250)
  })

  it('parses a comma-grouped rate the same way (tolerates the other thousands-separator convention)', () => {
    expect(parseFxRateInput('16,250')).toBe(16_250)
  })

  it('tolerates surrounding whitespace', () => {
    expect(parseFxRateInput('  12.050  ')).toBe(12_050)
  })

  it('rejects an implausibly small value instead of silently accepting it', () => {
    // This is exactly the failure mode from I7: "16.250" mis-parsed as 16 by the old parser.
    expect(parseFxRateInput('16')).toBeNull()
    expect(parseFxRateInput(String(MIN_PLAUSIBLE_FX_RATE - 1))).toBeNull()
  })

  it('rejects an implausibly large value', () => {
    expect(parseFxRateInput(String(MAX_PLAUSIBLE_FX_RATE + 1))).toBeNull()
  })

  it('accepts the bounds themselves', () => {
    expect(parseFxRateInput(String(MIN_PLAUSIBLE_FX_RATE))).toBe(MIN_PLAUSIBLE_FX_RATE)
    expect(parseFxRateInput(String(MAX_PLAUSIBLE_FX_RATE))).toBe(MAX_PLAUSIBLE_FX_RATE)
  })

  it('rejects zero, negative, empty and non-numeric input', () => {
    expect(parseFxRateInput('0')).toBeNull()
    expect(parseFxRateInput('-16250')).toBeNull()
    expect(parseFxRateInput('')).toBeNull()
    expect(parseFxRateInput('abc')).toBeNull()
  })

  it('rejects an ambiguous decimal (not a valid 3-digit grouping) rather than guessing', () => {
    expect(parseFxRateInput('16.25')).toBeNull()
  })
})

// Wave F #7 — a manual holding-price override (Investments.tsx) is priced in the holding's own
// currency, which for gold/stocks/crypto is often USD/SGD/CNY (2 decimals), not always IDR. The
// old behaviour rounded every currency to a whole number, so a $12.40 gold price silently became
// $12. `parseShorthandAmount` now rounds to the CURRENCY's own precision instead of always to 0.
describe('parseShorthandAmount', () => {
  it('defaults to IDR, rounding to a whole number (existing whole-number callers are unaffected)', () => {
    expect(parseShorthandAmount('45k')).toBe(45_000)
    expect(parseShorthandAmount('1.2m')).toBe(1_200_000)
    expect(parseShorthandAmount('12.7')).toBe(13)
  })

  it('keeps JPY whole-number too, since JPY has no subunit', () => {
    expect(parseShorthandAmount('1500.6', 'JPY')).toBe(1_501)
  })

  it('preserves cents for a 2-decimal currency (USD/SGD/CNY) instead of rounding them away', () => {
    expect(parseShorthandAmount('12.40', 'USD')).toBe(12.4)
    expect(parseShorthandAmount('12.4', 'SGD')).toBe(12.4)
    expect(parseShorthandAmount('99.999', 'CNY')).toBe(100)
  })

  it('rounds a 2-decimal currency to its own precision rather than more decimals than it supports', () => {
    expect(parseShorthandAmount('12.4567', 'USD')).toBe(12.46)
  })

  it('applies shorthand suffixes before rounding to the currency precision', () => {
    expect(parseShorthandAmount('1.256k', 'USD')).toBe(1_256)
  })

  it('rejects malformed input regardless of currency', () => {
    expect(parseShorthandAmount('abc', 'USD')).toBeNull()
    expect(parseShorthandAmount('', 'USD')).toBeNull()
  })
})
