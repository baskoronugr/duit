import { describe, it, expect } from 'vitest'
import { suggestRebalance, monthsBehind } from './reprioritize'
import type { Goal } from './mockData'

function goal(overrides: Partial<Goal>): Goal {
  return {
    id: 'g',
    name: 'Goal',
    owner: 'Bas',
    weight: 20,
    target: 10_000_000,
    saved: 1_000_000,
    currency: 'IDR',
    status: 'on-track',
    statusText: 'on track',
    color: '#34D399',
    backing: 'manual',
    ...overrides,
  }
}

describe('monthsBehind', () => {
  it('parses the leading month count', () => {
    expect(monthsBehind('2 months behind')).toBe(2)
    expect(monthsBehind('1 month behind')).toBe(1)
  })

  it('returns 0 for text with no leading count', () => {
    expect(monthsBehind('on track · Nov 2026')).toBe(0)
    expect(monthsBehind('')).toBe(0)
  })
})

describe('suggestRebalance', () => {
  it('returns null when there are no goals', () => {
    expect(suggestRebalance([])).toBeNull()
  })

  it('returns null when no goal is behind', () => {
    const goals = [goal({ id: 'a', status: 'on-track' }), goal({ id: 'b', status: 'on-track' })]
    expect(suggestRebalance(goals)).toBeNull()
  })

  it('returns null when a goal is behind but no on-track goal has weight to spare', () => {
    const goals = [
      goal({ id: 'behind', status: 'behind', statusText: '2 months behind', weight: 20 }),
      goal({ id: 'source', status: 'on-track', weight: 5 }), // 5 - 5 = 0, not > 0
    ]
    expect(suggestRebalance(goals)).toBeNull()
  })

  it('picks the goal furthest behind by parsed month count, not by weight or list order', () => {
    const goals = [
      goal({ id: 'trip', name: 'Trip Jepang', status: 'behind', statusText: '2 months behind', weight: 30 }),
      goal({ id: 'umrah', name: 'Umrah', status: 'behind', statusText: '1 month behind', weight: 10 }),
      goal({ id: 'emergency', name: 'Dana Darurat', status: 'on-track', weight: 45 }),
      goal({ id: 'phone', name: 'New Phone', status: 'on-track', weight: 15 }),
    ]
    const result = suggestRebalance(goals)
    expect(result?.behindGoal.id).toBe('trip')
  })

  it('picks the on-track candidate with the most weight as the source', () => {
    const goals = [
      goal({ id: 'behind', status: 'behind', statusText: '2 months behind', weight: 30 }),
      goal({ id: 'small', status: 'on-track', weight: 15 }),
      goal({ id: 'big', status: 'on-track', weight: 45 }),
    ]
    const result = suggestRebalance(goals)
    expect(result?.sourceGoal.id).toBe('big')
  })

  it('caps the shift at 5 points and keeps weight conserved between the two goals', () => {
    const goals = [
      goal({ id: 'behind', status: 'behind', statusText: '2 months behind', weight: 30 }),
      goal({ id: 'source', status: 'on-track', weight: 45 }),
    ]
    const result = suggestRebalance(goals)
    expect(result?.shiftPct).toBe(5)
    expect(result?.behindNewWeight).toBe(35)
    expect(result?.sourceNewWeight).toBe(40)
  })

  it('shrinks the shift so the source never drops below the minimum floor', () => {
    const goals = [
      goal({ id: 'behind', status: 'behind', statusText: '2 months behind', weight: 30 }),
      goal({ id: 'source', status: 'on-track', weight: 8 }), // only 3 points to spare (8 - 5 floor)
    ]
    const result = suggestRebalance(goals)
    expect(result?.shiftPct).toBe(3)
    expect(result?.sourceNewWeight).toBe(5)
  })

  it('excludes the behind goal itself from source candidates even if marked on-track elsewhere', () => {
    const goals = [
      goal({ id: 'behind', status: 'behind', statusText: '3 months behind', weight: 50 }),
    ]
    expect(suggestRebalance(goals)).toBeNull()
  })
})
