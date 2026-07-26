import { describe, it, expect } from 'vitest'
import { axisKeys, axisLabels, type LineSeries } from './LineChart'

/**
 * Regression coverage for the "same month across years collapses" bug: LineChart used to key its
 * x-axis by the short display label (e.g. 'Jul'), so once a trend series spanned more than 12
 * months, 'Jul 2025' and 'Jul 2026' shared one axis slot and one of the two points silently
 * vanished. The fix keys by a stable, unique `x` (e.g. 'YYYY-MM') and keeps the short text as a
 * separate, purely cosmetic `label`.
 */
describe('axisKeys', () => {
  it('keeps every month distinct across a >12-month series spanning two calendar years', () => {
    const months = [
      '2025-06', '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12',
      '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07',
    ]
    const series: LineSeries[] = [
      { points: months.map((m, i) => ({ x: m, y: i, label: m.slice(5) })), color: '#000' },
    ]

    const keys = axisKeys(series)

    expect(keys).toHaveLength(14)
    expect(keys).toEqual(months) // already sorted ascending — 'YYYY-MM' sorts lexicographically in date order
    // both same-month-different-year entries survive as distinct keys
    expect(keys).toContain('2025-07')
    expect(keys).toContain('2026-07')
  })

  it('sorts keys chronologically regardless of input order', () => {
    const series: LineSeries[] = [
      { points: [
        { x: '2026-01', y: 1 },
        { x: '2025-12', y: 2 },
        { x: '2026-02', y: 3 },
      ], color: '#000' },
    ]
    expect(axisKeys(series)).toEqual(['2025-12', '2026-01', '2026-02'])
  })

  it('de-duplicates the same key repeated across multiple series', () => {
    const series: LineSeries[] = [
      { points: [{ x: '2026-01', y: 1 }, { x: '2026-02', y: 2 }], color: '#000' },
      { points: [{ x: '2026-01', y: 10 }, { x: '2026-02', y: 20 }], color: '#fff' },
    ]
    expect(axisKeys(series)).toEqual(['2026-01', '2026-02'])
  })
})

describe('axisLabels', () => {
  it('keeps a short display label distinct per unique key even when two keys share the same label text', () => {
    const series: LineSeries[] = [
      { points: [
        { x: '2025-07', y: 1, label: 'Jul' },
        { x: '2026-07', y: 2, label: 'Jul' },
      ], color: '#000' },
    ]
    const labels = axisLabels(series)
    expect(labels.get('2025-07')).toBe('Jul')
    expect(labels.get('2026-07')).toBe('Jul')
    expect(labels.size).toBe(2)
  })

  it('falls back to the key itself when no label is given', () => {
    const series: LineSeries[] = [{ points: [{ x: '2026' , y: 1 }], color: '#000' }]
    expect(axisLabels(series).get('2026')).toBe('2026')
  })
})
