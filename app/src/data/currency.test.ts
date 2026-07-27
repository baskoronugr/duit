import { describe, it, expect } from 'vitest'
import { parseFxRateInput, MIN_PLAUSIBLE_FX_RATE, MAX_PLAUSIBLE_FX_RATE } from './currency'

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
