import { describe, it, expect } from 'vitest'
import {
  goalContribution,
  portfolioInflowIdr,
  contributedThisMonthIdr,
  isMeaningfullyBehindPlan,
  isContributionTracked,
  trackedSavingsPlanIdr,
} from './contributions'
import type { Goal, Transaction } from './mockData'
import type { FxToIdr } from './prices'
import type { Snapshot } from './snapshots'

const fx: FxToIdr = { IDR: 1, USD: 16_000, JPY: 100, SGD: 12_000, CNY: 2_200 }

function txn(overrides: Partial<Transaction>): Transaction {
  return {
    id: 't',
    merchant: 'Merchant',
    category: 'Other',
    categoryColor: '#000000',
    account: 'Account',
    accountId: 'acc',
    amount: 0,
    currency: 'IDR',
    date: '2026-07-01',
    owner: 'Bas',
    source: 'manual',
    type: 'expense',
    ...overrides,
  }
}

function goal(overrides: Partial<Goal>): Goal {
  return {
    id: 'g',
    name: 'Goal',
    owner: 'Bas',
    weight: 10,
    target: 1_000_000,
    saved: 0,
    currency: 'IDR',
    status: 'on-track',
    statusText: 'on track',
    color: '#000000',
    backing: 'manual',
    ...overrides,
  }
}

function snapshot(overrides: Partial<Snapshot>): Snapshot {
  return {
    id: '2026-06',
    month: '2026-06',
    dateISO: '2026-06-30T00:00:00.000Z',
    netWorthIdr: 0,
    cashIdr: 0,
    portfolioIdr: 0,
    debtIdr: 0,
    investedIdr: 0,
    recordedAt: 0,
    ...overrides,
  }
}

// year/month0 convention throughout: July 2026 == (2026, 6)
const Y = 2026
const M0 = 6
// `portfolioInflowIdr` (and anything that calls it) only answers for the actual current month —
// pin "now" to match Y/M0 explicitly rather than relying on the real wall clock happening to
// agree, so these tests stay deterministic regardless of what day they actually run.
const NOW = new Date(2026, 6, 15)

describe('goalContribution', () => {
  it('manual: reports not-tracked, never a number', () => {
    const g = goal({ backing: 'manual' })
    const result = goalContribution(g, [g], [], 0, [], fx, Y, M0)
    expect(result).toEqual({ kind: 'not-tracked' })
  })

  it('pocket: nets transfers in and out of the goal pocket during the month', () => {
    const g = goal({ backing: 'pocket', pocketAccountId: 'trip-pocket' })
    const txns: Transaction[] = [
      txn({ id: 'in1', type: 'transfer', accountId: 'bca', toAccountId: 'trip-pocket', amount: 500_000, date: '2026-07-10' }),
      txn({ id: 'out1', type: 'transfer', accountId: 'trip-pocket', toAccountId: 'bca', amount: 150_000, date: '2026-07-15' }),
      // Different month — must be excluded.
      txn({ id: 'in-june', type: 'transfer', accountId: 'bca', toAccountId: 'trip-pocket', amount: 999_999, date: '2026-06-20' }),
    ]
    const result = goalContribution(g, [g], txns, 0, [], fx, Y, M0)
    expect(result).toEqual({ kind: 'tracked', amountIdr: 350_000 })
  })

  it('pocket: a withdrawal exceeding this month\'s deposits nets negative (a real number, not clamped to 0)', () => {
    const g = goal({ backing: 'pocket', pocketAccountId: 'trip-pocket' })
    const txns: Transaction[] = [
      txn({ id: 'in1', type: 'transfer', accountId: 'bca', toAccountId: 'trip-pocket', amount: 100_000, date: '2026-07-10' }),
      txn({ id: 'out1', type: 'transfer', accountId: 'trip-pocket', toAccountId: 'bca', amount: 600_000, date: '2026-07-15' }),
    ]
    const result = goalContribution(g, [g], txns, 0, [], fx, Y, M0)
    expect(result).toEqual({ kind: 'tracked', amountIdr: -500_000 })
  })

  it('pocket: no transfers this month reports tracked zero (not not-tracked)', () => {
    const g = goal({ backing: 'pocket', pocketAccountId: 'trip-pocket' })
    const result = goalContribution(g, [g], [], 0, [], fx, Y, M0)
    expect(result).toEqual({ kind: 'tracked', amountIdr: 0 })
  })

  it('pocket: converts a non-IDR transfer leg using fx', () => {
    const g = goal({ backing: 'pocket', pocketAccountId: 'usd-pocket' })
    const txns: Transaction[] = [
      txn({ type: 'transfer', accountId: 'wise', toAccountId: 'usd-pocket', amount: 100, currency: 'USD', date: '2026-07-05' }),
    ]
    const result = goalContribution(g, [g], txns, 0, [], fx, Y, M0)
    expect(result).toEqual({ kind: 'tracked', amountIdr: 100 * 16_000 })
  })

  it('portfolio: weighted share of the invested-amount increase since last month', () => {
    const g1 = goal({ id: 'g1', backing: 'portfolio', weight: 30 })
    const g2 = goal({ id: 'g2', backing: 'portfolio', weight: 70 })
    const prev = snapshot({ month: '2026-06', investedIdr: 10_000_000 })
    // invested grew 10,000,000 -> 13,000,000 this month = 3,000,000 real inflow
    const result1 = goalContribution(g1, [g1, g2], [], 13_000_000, [prev], fx, Y, M0, NOW)
    const result2 = goalContribution(g2, [g1, g2], [], 13_000_000, [prev], fx, Y, M0, NOW)
    expect(result1).toEqual({ kind: 'tracked', amountIdr: 0.3 * 3_000_000 })
    expect(result2).toEqual({ kind: 'tracked', amountIdr: 0.7 * 3_000_000 })
  })

  it('portfolio: reports zero when only market value moved, not invested amount', () => {
    const g1 = goal({ id: 'g1', backing: 'portfolio', weight: 100 })
    const prev = snapshot({ month: '2026-06', investedIdr: 10_000_000 })
    // currentInvestedIdr unchanged from last month even though market value (not modeled here) moved.
    const result = goalContribution(g1, [g1], [], 10_000_000, [prev], fx, Y, M0, NOW)
    expect(result).toEqual({ kind: 'tracked', amountIdr: 0 })
  })

  it('portfolio: guards divide-by-zero when there are no portfolio-backed goals', () => {
    const manualOnly = goal({ id: 'g2', backing: 'manual', weight: 70 })
    const g1 = goal({ id: 'g1', backing: 'portfolio', weight: 30 })
    const prev = snapshot({ month: '2026-06', investedIdr: 10_000_000 })
    const result = goalContribution(g1, [manualOnly], [], 13_000_000, [prev], fx, Y, M0, NOW)
    expect(result).toEqual({ kind: 'tracked', amountIdr: 0 })
  })
})

describe('portfolioInflowIdr', () => {
  it('is the increase in invested amount since last month, floored at 0', () => {
    const prev = snapshot({ month: '2026-06', investedIdr: 10_000_000 })
    expect(portfolioInflowIdr(13_000_000, [prev], Y, M0, NOW)).toBe(3_000_000)
  })

  it('never goes negative when invested amount decreased (e.g. a sell)', () => {
    const prev = snapshot({ month: '2026-06', investedIdr: 10_000_000 })
    expect(portfolioInflowIdr(4_000_000, [prev], Y, M0, NOW)).toBe(0)
  })

  it('is 0 when there is no prior-month snapshot to compare against', () => {
    expect(portfolioInflowIdr(13_000_000, [], Y, M0, NOW)).toBe(0)
  })

  it('is 0 when the prior snapshot predates investedIdr tracking (field missing)', () => {
    const legacy = snapshot({ month: '2026-06' })
    delete (legacy as Partial<Snapshot>).investedIdr
    expect(portfolioInflowIdr(13_000_000, [legacy], Y, M0, NOW)).toBe(0)
  })

  // Wave F #8 — currentInvestedIdr is always TODAY's live figure; it has no way to represent any
  // other month. Asking for a month other than the actual current one must fail loudly instead of
  // silently comparing today's total against the wrong month's baseline and calling it that
  // month's inflow.
  it('throws when asked for a month other than the actual current month', () => {
    const prev = snapshot({ month: '2026-05', investedIdr: 8_000_000 })
    expect(() => portfolioInflowIdr(13_000_000, [prev], 2026, 5, NOW)).toThrow()
  })

  it('defaults `now` to the real clock, so a genuinely current-month call needs no override', () => {
    const now = new Date()
    const prev = snapshot({ month: previousMonthKeyForTest(now), investedIdr: 1_000 })
    expect(portfolioInflowIdr(1_500, [prev], now.getFullYear(), now.getMonth())).toBe(500)
  })
})

/** Mirrors contributions.ts's private previousMonthKey, kept local so this one test doesn't need
 *  it exported just for this assertion. */
function previousMonthKeyForTest(now: Date): string {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

describe('contributedThisMonthIdr', () => {
  it('sums tracked contributions and flags when a manual goal is excluded', () => {
    const gPocket = goal({ id: 'g1', backing: 'pocket', pocketAccountId: 'trip-pocket', weight: 40 })
    const gManual = goal({ id: 'g2', backing: 'manual', weight: 60 })
    const txns: Transaction[] = [
      txn({ type: 'transfer', accountId: 'bca', toAccountId: 'trip-pocket', amount: 500_000, date: '2026-07-10' }),
    ]
    const result = contributedThisMonthIdr([gPocket, gManual], txns, 0, [], fx, Y, M0)
    expect(result).toEqual({ totalIdr: 500_000, hasUntracked: true })
  })

  it('hasUntracked is false when every goal is measurable', () => {
    const gPocket = goal({ id: 'g1', backing: 'pocket', pocketAccountId: 'trip-pocket', weight: 100 })
    const result = contributedThisMonthIdr([gPocket], [], 0, [], fx, Y, M0)
    expect(result).toEqual({ totalIdr: 0, hasUntracked: false })
  })

  it('totalIdr goes negative when a pocket withdrawal outweighs the month\'s deposits — not floored at 0', () => {
    const gPocket = goal({ id: 'g1', backing: 'pocket', pocketAccountId: 'trip-pocket', weight: 100 })
    const txns: Transaction[] = [
      txn({ id: 'out1', type: 'transfer', accountId: 'trip-pocket', toAccountId: 'bca', amount: 500_000, date: '2026-07-15' }),
    ]
    const result = contributedThisMonthIdr([gPocket], txns, 0, [], fx, Y, M0)
    expect(result).toEqual({ totalIdr: -500_000, hasUntracked: false })
  })
})

describe('isMeaningfullyBehindPlan', () => {
  it('is false when actual meets or exceeds planned', () => {
    expect(isMeaningfullyBehindPlan(1_000_000, 1_000_000)).toBe(false)
    expect(isMeaningfullyBehindPlan(1_000_000, 1_200_000)).toBe(false)
  })

  it('tolerates a shortfall within 10% of planned (rounding noise, not a real gap)', () => {
    expect(isMeaningfullyBehindPlan(1_000_000, 950_000)).toBe(false)
  })

  it('is true once the shortfall exceeds 10% of planned', () => {
    expect(isMeaningfullyBehindPlan(1_000_000, 850_000)).toBe(true)
  })

  it('is always true for a net-withdrawal (negative) actual, since the gap exceeds planned outright', () => {
    expect(isMeaningfullyBehindPlan(1_000_000, -500_000)).toBe(true)
  })

  it('is false when nothing is planned, regardless of actual — no baseline to fall behind on', () => {
    expect(isMeaningfullyBehindPlan(0, -500_000)).toBe(false)
  })
})

describe('isContributionTracked', () => {
  it('is false only for manual backing — pocket and portfolio are always measurable', () => {
    expect(isContributionTracked(goal({ backing: 'manual' }))).toBe(false)
    expect(isContributionTracked(goal({ backing: 'pocket' }))).toBe(true)
    expect(isContributionTracked(goal({ backing: 'portfolio' }))).toBe(true)
  })
})

// I8 — the aggregate "behind plan" banner must compare a planned figure against an actual figure
// covering the SAME set of goals. `contributedThisMonthIdr`'s totalIdr excludes manual-backed
// goals (unmeasurable by design); `trackedSavingsPlanIdr` mirrors that same exclusion on the plan
// side, so a household that fully funds every trackable goal is never told it's behind just
// because a manual goal's planned share can't be measured.
describe('trackedSavingsPlanIdr', () => {
  it('excludes a manual-backed goal\'s planned share from the total', () => {
    const g1 = goal({ id: 'g1', backing: 'pocket', weight: 40 })
    const g2 = goal({ id: 'g2', backing: 'portfolio', weight: 30 })
    const g3 = goal({ id: 'g3', backing: 'manual', weight: 30 })
    const plannedByGoalId = new Map([
      ['g1', 3_200_000],
      ['g2', 2_400_000],
      ['g3', 2_400_000],
    ])
    // Reproduces the I8 failure scenario: full plan is 8,000,000, but only the two tracked
    // goals' 5,600,000 combined share should be compared against the actual tracked contribution.
    expect(trackedSavingsPlanIdr([g1, g2, g3], plannedByGoalId)).toBe(5_600_000)
  })

  it('equals the full plan total when every goal is tracked', () => {
    const g1 = goal({ id: 'g1', backing: 'pocket', weight: 100 })
    const plannedByGoalId = new Map([['g1', 8_000_000]])
    expect(trackedSavingsPlanIdr([g1], plannedByGoalId)).toBe(8_000_000)
  })

  it('is 0 when every goal is manual-backed', () => {
    const g1 = goal({ id: 'g1', backing: 'manual', weight: 100 })
    const plannedByGoalId = new Map([['g1', 8_000_000]])
    expect(trackedSavingsPlanIdr([g1], plannedByGoalId)).toBe(0)
  })

  it('is 0 for an empty goal list', () => {
    expect(trackedSavingsPlanIdr([], new Map())).toBe(0)
  })
})
