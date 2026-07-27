import { describe, it, expect } from 'vitest'
import {
  spendingTrend,
  categoryBreakdown,
  budgetPerformance,
  portfolioAllocation,
  netWorthTrend,
  snapshotForMonth,
  percentChange,
  ownerComparison,
  cashFlowSankey,
  spendingBuckets,
  categoryBreakdownWithDelta,
  categoryDeepDive,
  byCurrencyBreakdown,
  categoriesToCsv,
  type CategorySliceWithDelta,
} from './analysis'
import type { Account, Transaction, Holding, BudgetCategory } from './mockData'
import type { Snapshot } from './snapshots'
import type { FxToIdr } from './prices'

const fx: FxToIdr = { IDR: 1, USD: 16_000, JPY: 100, SGD: 12_000, CNY: 2_200 }

function account(overrides: Partial<Account>): Account {
  return {
    id: 'acc',
    name: 'Account',
    institution: 'Bank',
    masked: '',
    type: 'bank',
    currency: 'IDR',
    balance: 0,
    openingBalance: 0,
    owner: 'Bas',
    color: '#000000',
    ...overrides,
  }
}

function holding(overrides: Partial<Holding>): Holding {
  return {
    id: 'h',
    name: 'Holding',
    assetClass: 'Gold',
    quantity: 1,
    unit: 'unit',
    priceCurrency: 'IDR',
    invested: 0,
    currentValue: 0,
    gainPercent: 0,
    owner: 'Bas',
    ...overrides,
  }
}

function txn(overrides: Partial<Transaction>): Transaction {
  return {
    id: 't',
    merchant: 'Merchant',
    category: 'Other',
    categoryColor: '#000000',
    account: 'BCA Utama',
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

function budget(overrides: Partial<BudgetCategory>): BudgetCategory {
  return {
    id: 'cat',
    name: 'Category',
    icon: 'more-horizontal',
    color: '#8E8E99',
    weight: 0,
    spent: 0,
    budget: 0,
    ...overrides,
  }
}

describe('spendingTrend', () => {
  const now = new Date('2026-07-25T10:00:00.000Z')
  const txns: Transaction[] = [
    txn({ id: 'may-exp', amount: -1_000_000, date: '2026-05-10', type: 'expense' }),
    txn({ id: 'may-inc', amount: 2_000_000, date: '2026-05-12', type: 'income' }),
    txn({ id: 'jun-exp', amount: -3_000_000, date: '2026-06-05', type: 'expense' }),
    txn({ id: 'jul-exp', amount: -500_000, date: '2026-07-18', type: 'expense' }),
    txn({ id: 'jul-inc', amount: 5_000_000, date: '2026-07-17', type: 'income' }),
    txn({ id: 'apr-exp', amount: -999_999, date: '2026-04-01', type: 'expense' }), // out of the 3-month window
  ]

  it('returns the last N months oldest-to-newest, with month keys and short labels', () => {
    const trend = spendingTrend(txns, fx, 3, now)
    expect(trend.map((p) => p.month)).toEqual(['2026-05', '2026-06', '2026-07'])
    expect(trend.map((p) => p.label)).toEqual(['May', 'Jun', 'Jul'])
  })

  it("computes a given month's spent/income/net", () => {
    const trend = spendingTrend(txns, fx, 3, now)
    const july = trend.find((p) => p.month === '2026-07')!
    expect(july.spent).toBe(500_000)
    expect(july.income).toBe(5_000_000)
    expect(july.net).toBe(4_500_000)

    const may = trend.find((p) => p.month === '2026-05')!
    expect(may.spent).toBe(1_000_000)
    expect(may.income).toBe(2_000_000)
    expect(may.net).toBe(1_000_000)
  })

  it('defaults to 6 months', () => {
    expect(spendingTrend(txns, fx, undefined, now)).toHaveLength(6)
  })
})

describe('categoryBreakdown', () => {
  const txns: Transaction[] = [
    txn({ id: 't1', category: 'Groceries', amount: -600_000, date: '2026-07-05' }),
    txn({ id: 't2', category: 'Dining', amount: -300_000, date: '2026-07-06' }),
    txn({ id: 't3', category: 'Groceries', amount: -100_000, date: '2026-07-07' }),
    txn({ id: 't4', category: 'Subscription', amount: -50_000, date: '2026-07-08' }), // legacy alias -> Subscriptions
    txn({ id: 'out', category: 'Groceries', amount: -999_999, date: '2026-06-01' }), // out of month
  ]

  it('sorts by amount descending and shares sum to ~100', () => {
    const result = categoryBreakdown(txns, fx, 2026, 6)
    expect(result.map((c) => c.name)).toEqual(['Groceries', 'Dining', 'Subscriptions'])
    expect(result[0].amount).toBe(700_000)

    const totalShare = result.reduce((sum, c) => sum + c.share, 0)
    expect(totalShare).toBeCloseTo(100, 6)
  })

  it('resolves colors from CATEGORIES, falling back for unknown names', () => {
    const result = categoryBreakdown(txns, fx, 2026, 6)
    expect(result.find((c) => c.name === 'Groceries')?.color).toBe('#2DD4BF')
    expect(result.find((c) => c.name === 'Subscriptions')?.color).toBe('#FB923C')
  })

  it('returns an empty array (no divide-by-zero) when there is no spend that month', () => {
    expect(categoryBreakdown([], fx, 2026, 6)).toEqual([])
  })
})

describe('budgetPerformance', () => {
  const budgets: BudgetCategory[] = [
    budget({ id: 'groceries', name: 'Groceries', color: '#2DD4BF', budget: 1_000_000 }),
    budget({ id: 'dining', name: 'Dining', color: '#60A5FA', budget: 200_000 }),
    budget({ id: 'transport', name: 'Transport', color: '#F472B6', budget: 0 }),
  ]
  const txns: Transaction[] = [
    txn({ id: 't1', category: 'Groceries', amount: -600_000, date: '2026-07-05' }),
    txn({ id: 't2', category: 'Dining', amount: -350_000, date: '2026-07-06' }), // over budget
  ]

  it('computes pct used and flags over-budget categories', () => {
    const result = budgetPerformance(budgets, txns, fx, 2026, 6)
    const groceries = result.find((b) => b.name === 'Groceries')!
    expect(groceries.spent).toBe(600_000)
    expect(groceries.pct).toBe(60)
    expect(groceries.over).toBe(false)

    const dining = result.find((b) => b.name === 'Dining')!
    expect(dining.spent).toBe(350_000)
    expect(dining.pct).toBe(175)
    expect(dining.over).toBe(true)
  })

  it('guards divide-by-zero: pct is 0 when budget is 0', () => {
    const result = budgetPerformance(budgets, txns, fx, 2026, 6)
    const transport = result.find((b) => b.name === 'Transport')!
    expect(transport.pct).toBe(0)
    expect(transport.over).toBe(false)
  })
})

describe('portfolioAllocation', () => {
  const holdings: Holding[] = [
    holding({ id: 'antam', assetClass: 'Gold', priceCurrency: 'IDR', invested: 10_000_000, currentValue: 12_000_000 }),
    holding({ id: 'bbca', assetClass: 'Stocks', priceCurrency: 'IDR', invested: 3_600_000, currentValue: 4_120_000 }),
    holding({ id: 'btc', assetClass: 'Crypto', quantity: 0.05, priceCurrency: 'USD', invested: 1_000, currentValue: 1_400 }),
  ]
  const cryptoUsd = (coinId: string) => (coinId === 'bitcoin' ? 30_000 : undefined)

  it('groups by asset class, shares sum to ~100, sorted by value descending', () => {
    const result = portfolioAllocation(holdings, fx, cryptoUsd)
    // gold: 12,000,000; crypto (live): 0.05*30,000*16,000 = 24,000,000; stocks: 4,120,000
    expect(result.map((r) => r.assetClass)).toEqual(['Crypto', 'Gold', 'Stocks'])
    const totalShare = result.reduce((sum, r) => sum + r.share, 0)
    expect(totalShare).toBeCloseTo(100, 6)
  })

  it('computes gainPct for the live-priced crypto class from live value vs invested', () => {
    const result = portfolioAllocation(holdings, fx, cryptoUsd)
    const crypto = result.find((r) => r.assetClass === 'Crypto')!
    // invested: 1,000*16,000 = 16,000,000; value: 24,000,000; gain% = 8,000,000/16,000,000*100 = 50
    expect(crypto.valueIdr).toBe(24_000_000)
    expect(crypto.gainPct).toBeCloseTo(50, 6)
  })

  it('returns an empty array for no holdings', () => {
    expect(portfolioAllocation([], fx, cryptoUsd)).toEqual([])
  })
})

describe('netWorthTrend', () => {
  function snapshot(overrides: Partial<Snapshot>): Snapshot {
    return {
      id: '2026-01',
      month: '2026-01',
      dateISO: '2026-01-01T00:00:00.000Z',
      netWorthIdr: 0,
      cashIdr: 0,
      portfolioIdr: 0,
      debtIdr: 0,
      investedIdr: 0,
      recordedAt: 0,
      ...overrides,
    }
  }

  it('sorts snapshots by month ascending and maps the four figures', () => {
    const snapshots: Snapshot[] = [
      snapshot({ id: '2026-07', month: '2026-07', netWorthIdr: 300_000_000 }),
      snapshot({ id: '2026-05', month: '2026-05', netWorthIdr: 250_000_000 }),
      snapshot({ id: '2026-06', month: '2026-06', netWorthIdr: 280_000_000 }),
    ]
    const trend = netWorthTrend(snapshots)
    expect(trend.map((t) => t.month)).toEqual(['2026-05', '2026-06', '2026-07'])
    expect(trend[0].netWorthIdr).toBe(250_000_000)
  })

  it('returns an empty array for no snapshots', () => {
    expect(netWorthTrend([])).toEqual([])
  })
})

describe('snapshotForMonth', () => {
  function snapshot(overrides: Partial<Snapshot>): Snapshot {
    return {
      id: '2026-01',
      month: '2026-01',
      dateISO: '2026-01-01T00:00:00.000Z',
      netWorthIdr: 0,
      cashIdr: 0,
      portfolioIdr: 0,
      debtIdr: 0,
      investedIdr: 0,
      recordedAt: 0,
      ...overrides,
    }
  }

  it('finds the snapshot matching the given year/month0', () => {
    const snapshots: Snapshot[] = [
      snapshot({ id: '2026-06', month: '2026-06', netWorthIdr: 200_000_000 }),
      snapshot({ id: '2026-07', month: '2026-07', netWorthIdr: 210_000_000 }),
    ]
    const found = snapshotForMonth(snapshots, 2026, 5) // June is month0 = 5
    expect(found?.netWorthIdr).toBe(200_000_000)
  })

  it('returns undefined when no snapshot exists for that month (single-snapshot DB)', () => {
    const snapshots: Snapshot[] = [snapshot({ id: '2026-07', month: '2026-07' })]
    expect(snapshotForMonth(snapshots, 2026, 5)).toBeUndefined()
  })

  it('returns undefined for an empty snapshot collection (fresh install)', () => {
    expect(snapshotForMonth([], 2026, 5)).toBeUndefined()
  })
})

describe('percentChange', () => {
  it('computes a normal two-month comparison', () => {
    expect(percentChange(220_000_000, 200_000_000)).toBe(10)
    expect(percentChange(180_000_000, 200_000_000)).toBe(-10)
  })

  it('returns null when there is no prior value (undefined — nothing to compare against)', () => {
    expect(percentChange(220_000_000, undefined)).toBeNull()
  })

  it('returns null instead of dividing by zero when the prior value was zero', () => {
    expect(percentChange(500_000, 0)).toBeNull()
  })
})

describe('ownerComparison', () => {
  const accounts: Account[] = [
    account({ id: 'bas-bank', owner: 'Bas', currency: 'IDR', openingBalance: 10_000_000 }),
    account({ id: 'tere-bank', owner: 'Tere', currency: 'IDR', openingBalance: 5_000_000 }),
  ]
  const holdings: Holding[] = [
    holding({ id: 'bas-gold', owner: 'Bas', assetClass: 'Gold', priceCurrency: 'IDR', invested: 1_000_000, currentValue: 1_200_000 }),
    holding({ id: 'tere-reksa', owner: 'Tere', assetClass: 'Reksadana', priceCurrency: 'IDR', invested: 2_000_000, currentValue: 2_100_000 }),
  ]
  const cryptoUsd = () => undefined
  const txns: Transaction[] = [
    txn({ id: 'bas-exp', owner: 'Bas', accountId: 'bas-bank', amount: -200_000, date: '2026-07-05' }),
    txn({ id: 'tere-exp', owner: 'Tere', accountId: 'tere-bank', amount: -100_000, date: '2026-07-06' }),
    txn({ id: 'shared-exp', owner: 'Bas', accountId: 'bas-bank', amount: -300_000, date: '2026-07-07', shared: true }),
  ]

  it("splits spend over the given date range per owner, counting shared expenses for both", () => {
    const result = ownerComparison(accounts, holdings, txns, fx, cryptoUsd, '2026-07-01', '2026-07-31')
    const bas = result.find((o) => o.owner === 'Bas')!
    const tere = result.find((o) => o.owner === 'Tere')!
    // Bas: 200,000 (own) + 300,000 (shared) = 500,000
    expect(bas.spent).toBe(500_000)
    // Tere: 100,000 (own) + 300,000 (shared, though paid from Bas's account) = 400,000
    expect(tere.spent).toBe(400_000)
  })

  it('excludes spend outside the given date range', () => {
    const result = ownerComparison(accounts, holdings, txns, fx, cryptoUsd, '2026-07-01', '2026-07-05')
    const bas = result.find((o) => o.owner === 'Bas')!
    // Only bas-exp (2026-07-05) falls in range; shared-exp (2026-07-07) is excluded.
    expect(bas.spent).toBe(200_000)
  })

  it('splits net worth per owner using only that owner\'s accounts/holdings, regardless of the date range', () => {
    const result = ownerComparison(accounts, holdings, txns, fx, cryptoUsd, '2026-07-01', '2026-07-31')
    const bas = result.find((o) => o.owner === 'Bas')!
    const tere = result.find((o) => o.owner === 'Tere')!
    // Bas cash: 10,000,000 - 200,000 - 300,000 = 9,500,000; + gold 1,200,000 = 10,700,000
    expect(bas.netWorthIdr).toBe(10_700_000)
    // Tere cash: 5,000,000 - 100,000 = 4,900,000; + reksadana 2,100,000 = 7,000,000
    expect(tere.netWorthIdr).toBe(7_000_000)
  })
})

describe('cashFlowSankey', () => {
  const txns: Transaction[] = [
    txn({ id: 'salary', type: 'income', amount: 10_000_000, date: '2026-07-02', category: 'Other' }),
    txn({ id: 'groceries', type: 'expense', category: 'Groceries', amount: -2_000_000, date: '2026-07-03' }),
    txn({ id: 'dining', type: 'expense', category: 'Dining', amount: -1_500_000, date: '2026-07-04' }),
    // different month — must not leak into July totals
    txn({ id: 'june-exp', type: 'expense', category: 'Groceries', amount: -900_000, date: '2026-06-15' }),
  ]

  it('conserves value: income = spent + saved, and spent = sum of category links', () => {
    const data = cashFlowSankey(txns, [], fx, 2026, 6)

    const incomeNode = data.nodes.find((n) => n.id === 'income')!
    const spentNode = data.nodes.find((n) => n.id === 'spent')!
    const savedNode = data.nodes.find((n) => n.id === 'saved')!
    expect(incomeNode.value).toBe(10_000_000)
    expect(spentNode.value).toBe(3_500_000)
    expect(savedNode.value).toBe(6_500_000)
    expect(spentNode.value + savedNode.value).toBe(incomeNode.value)

    const categoryLinks = data.links.filter((l) => l.source === 'spent')
    const categoryTotal = categoryLinks.reduce((sum, l) => sum + l.value, 0)
    expect(categoryTotal).toBe(spentNode.value)

    // income -> spent and income -> saved links also conserve against the income node
    const fromIncome = data.links.filter((l) => l.source === 'income')
    expect(fromIncome.reduce((sum, l) => sum + l.value, 0)).toBe(incomeNode.value)
  })

  it('creates one category node/link per spending category, matching categoryBreakdown amounts', () => {
    const data = cashFlowSankey(txns, [], fx, 2026, 6)
    const groceries = data.links.find((l) => l.target === 'cat:Groceries')
    const dining = data.links.find((l) => l.target === 'cat:Dining')
    expect(groceries?.value).toBe(2_000_000)
    expect(dining?.value).toBe(1_500_000)
  })

  it('floors saved at 0 when spend exceeds income (no saved node/link)', () => {
    const overspent: Transaction[] = [
      txn({ id: 'salary', type: 'income', amount: 1_000_000, date: '2026-07-02' }),
      txn({ id: 'big-expense', type: 'expense', category: 'Groceries', amount: -3_000_000, date: '2026-07-03' }),
    ]
    const data = cashFlowSankey(overspent, [], fx, 2026, 6)
    expect(data.nodes.find((n) => n.id === 'saved')).toBeUndefined()
    expect(data.links.some((l) => l.target === 'saved')).toBe(false)
    const spentNode = data.nodes.find((n) => n.id === 'spent')!
    expect(spentNode.value).toBe(3_000_000)
  })

  it('returns an empty structure when there is no income and no spend that month', () => {
    const empty: Transaction[] = [txn({ id: 'other-month', type: 'expense', amount: -500_000, date: '2026-06-01' })]
    const data = cashFlowSankey(empty, [], fx, 2026, 6)
    expect(data).toEqual({ nodes: [], links: [] })
  })
})

describe('spendingBuckets — daily', () => {
  const now = new Date('2026-07-15T10:00:00.000Z')
  const txns: Transaction[] = [
    txn({ id: 'today', amount: -100_000, date: '2026-07-15', type: 'expense' }),
    txn({ id: 'yesterday', amount: -50_000, date: '2026-07-14', type: 'expense' }),
    txn({ id: 'oldest-in-window', amount: -10_000, date: '2026-07-02', type: 'expense' }), // oldest of a 14-day window
    txn({ id: 'too-old', amount: -999_999, date: '2026-07-01', type: 'expense' }), // outside the 14-day window
  ]

  it('returns `count` daily buckets ending today, oldest to newest', () => {
    const buckets = spendingBuckets(txns, fx, 'daily', 14, now)
    expect(buckets).toHaveLength(14)
    expect(buckets[0].startISO).toBe('2026-07-02')
    expect(buckets[0].key).toBe('2026-07-02')
    expect(buckets[13].key).toBe('2026-07-15')
  })

  it('assigns each day its own spend, excluding transactions outside the window', () => {
    const buckets = spendingBuckets(txns, fx, 'daily', 14, now)
    const today = buckets.find((b) => b.key === '2026-07-15')!
    expect(today.spent).toBe(100_000)
    const oldest = buckets.find((b) => b.key === '2026-07-02')!
    expect(oldest.spent).toBe(10_000)
    const totalSpent = buckets.reduce((s, b) => s + b.spent, 0)
    expect(totalSpent).toBe(160_000) // excludes the 999,999 from 2026-07-01, one day before the window
  })
})

describe('spendingBuckets — weekly', () => {
  // 2026-07-15 is a Wednesday, so the current (Mon-start) week is 2026-07-13..2026-07-19.
  const now = new Date('2026-07-15T10:00:00.000Z')
  const txns: Transaction[] = [
    txn({ id: 'mon-this-week', amount: -100_000, date: '2026-07-13', type: 'expense' }),
    txn({ id: 'fri-this-week-future', amount: -500_000, date: '2026-07-17', type: 'expense' }), // after `now`
    txn({ id: 'prev-week', amount: -80_000, date: '2026-07-08', type: 'expense' }),
  ]

  it('aligns buckets to Monday-start weeks and clips the current (partial) week to `now`', () => {
    const buckets = spendingBuckets(txns, fx, 'weekly', 4, now)
    const current = buckets[buckets.length - 1]
    expect(current.startISO).toBe('2026-07-13')
    expect(current.endISO).toBe('2026-07-15') // clipped to `now`, not the natural 2026-07-19 week end
    expect(current.spent).toBe(100_000) // excludes the Friday txn dated after `now`
  })

  it('gives a full, unclipped range for a prior, fully-elapsed week', () => {
    const buckets = spendingBuckets(txns, fx, 'weekly', 4, now)
    const previous = buckets[buckets.length - 2]
    expect(previous.startISO).toBe('2026-07-06')
    expect(previous.endISO).toBe('2026-07-12')
    expect(previous.spent).toBe(80_000)
  })
})

describe('spendingBuckets — monthly', () => {
  const now = new Date('2026-07-15T10:00:00.000Z')
  const txns: Transaction[] = [
    txn({ id: 'before-now', amount: -200_000, date: '2026-07-10', type: 'expense' }),
    txn({ id: 'after-now', amount: -900_000, date: '2026-07-20', type: 'expense' }), // same month, after `now`
    txn({ id: 'june-full', amount: -300_000, date: '2026-06-28', type: 'expense' }),
  ]

  it('clips the current month to `now`, excluding same-month transactions dated after it', () => {
    const buckets = spendingBuckets(txns, fx, 'monthly', 3, now)
    const july = buckets.find((b) => b.key === '2026-07')!
    expect(july.endISO).toBe('2026-07-15')
    expect(july.spent).toBe(200_000)
  })

  it('gives a full natural month range for a fully-elapsed prior month', () => {
    const buckets = spendingBuckets(txns, fx, 'monthly', 3, now)
    const june = buckets.find((b) => b.key === '2026-06')!
    expect(june.startISO).toBe('2026-06-01')
    expect(june.endISO).toBe('2026-06-30')
    expect(june.spent).toBe(300_000)
  })
})

describe('spendingBuckets — yearly', () => {
  const now = new Date('2026-07-15T10:00:00.000Z')
  const txns: Transaction[] = [
    txn({ id: 'this-year', amount: -1_000_000, date: '2026-03-01', type: 'expense' }),
    txn({ id: 'future-this-year', amount: -5_000_000, date: '2026-12-01', type: 'expense' }), // after `now`
    txn({ id: 'last-year', amount: -2_000_000, date: '2025-05-01', type: 'expense' }),
  ]

  it('clips the current year to `now` and gives full ranges for prior years', () => {
    const buckets = spendingBuckets(txns, fx, 'yearly', 3, now)
    const y2026 = buckets.find((b) => b.key === '2026')!
    expect(y2026.endISO).toBe('2026-07-15')
    expect(y2026.spent).toBe(1_000_000)

    const y2025 = buckets.find((b) => b.key === '2025')!
    expect(y2025.startISO).toBe('2025-01-01')
    expect(y2025.endISO).toBe('2025-12-31')
    expect(y2025.spent).toBe(2_000_000)
  })
})

describe('spendingBuckets — weekly, crossing the year boundary', () => {
  // 2026-01-02 is a Friday; its Monday-start week is 2025-12-29..2026-01-04, spanning Dec -> Jan.
  const now = new Date('2026-01-02T10:00:00.000Z')
  const txns: Transaction[] = [
    txn({ id: 'dec-day', amount: -100_000, date: '2025-12-30', type: 'expense' }),
    txn({ id: 'jan-day', amount: -50_000, date: '2026-01-01', type: 'expense' }),
  ]

  it('keys and labels the Dec 29 – Jan 4 week correctly across the rollover', () => {
    const buckets = spendingBuckets(txns, fx, 'weekly', 2, now)
    const current = buckets[buckets.length - 1]
    expect(current.key).toBe('2025-12-29')
    expect(current.startISO).toBe('2025-12-29')
    expect(current.endISO).toBe('2026-01-02') // clipped to `now`
    expect(current.label).toBe('29 Dec')
    expect(current.rangeLabel).toBe('29 Dec – 04 Jan')
  })

  it('sums spend from both sides of the year boundary into the one bucket', () => {
    const buckets = spendingBuckets(txns, fx, 'weekly', 2, now)
    const current = buckets[buckets.length - 1]
    expect(current.spent).toBe(150_000)
  })
})

describe('spendingBuckets — monthly, crossing the year boundary', () => {
  const now = new Date('2026-01-15T10:00:00.000Z')
  const txns: Transaction[] = [
    txn({ id: 'dec-exp', amount: -400_000, date: '2025-12-20', type: 'expense' }),
    txn({ id: 'jan-exp', amount: -150_000, date: '2026-01-10', type: 'expense' }),
  ]

  it('keys and labels December 2025 and January 2026 correctly across the rollover', () => {
    const buckets = spendingBuckets(txns, fx, 'monthly', 2, now)
    const dec = buckets.find((b) => b.key === '2025-12')!
    expect(dec.label).toBe('Dec')
    expect(dec.rangeLabel).toBe('Dec 2025')
    expect(dec.startISO).toBe('2025-12-01')
    expect(dec.endISO).toBe('2025-12-31')
    expect(dec.spent).toBe(400_000)

    const jan = buckets.find((b) => b.key === '2026-01')!
    expect(jan.label).toBe('Jan')
    expect(jan.rangeLabel).toBe('Jan 2026')
    expect(jan.startISO).toBe('2026-01-01')
    expect(jan.endISO).toBe('2026-01-15') // clipped to `now`
    expect(jan.spent).toBe(150_000)
  })
})

describe('categoryBreakdownWithDelta', () => {
  const now = new Date('2026-07-25T10:00:00.000Z')
  const txns: Transaction[] = [
    txn({ id: 'jul-g', category: 'Groceries', amount: -1_200_000, date: '2026-07-05' }),
    txn({ id: 'jul-d', category: 'Dining', amount: -300_000, date: '2026-07-06' }),
    txn({ id: 'jun-g', category: 'Groceries', amount: -1_000_000, date: '2026-06-05' }), // prior period, lower
    txn({ id: 'jun-t', category: 'Transport', amount: -200_000, date: '2026-06-06' }), // prior only — zero this period
  ]
  // buckets[0] = June (oldest — no prior bucket available), buckets[1] = July (current)
  const buckets = spendingBuckets(txns, fx, 'monthly', 2, now)

  it('computes an increase delta vs the previous bucket', () => {
    const result = categoryBreakdownWithDelta(txns, fx, buckets, 1)
    const groceries = result.find((c) => c.name === 'Groceries')!
    // 1,200,000 vs 1,000,000 -> +20%
    expect(groceries.deltaPct).toBeCloseTo(20, 6)
  })

  it("renders 'new' — not null — when the prior bucket existed but had zero spend in this category", () => {
    const result = categoryBreakdownWithDelta(txns, fx, buckets, 1)
    const dining = result.find((c) => c.name === 'Dining')!
    // June (the prior bucket) existed but had no Dining spend at all; July has 300,000 — a real signal.
    expect(dining.deltaPct).toBe('new')
  })

  it('returns a null delta for every category in the first bucket of the range (no prior period at all)', () => {
    const result = categoryBreakdownWithDelta(txns, fx, buckets, 0)
    expect(result.length).toBeGreaterThan(0)
    expect(result.every((c) => c.deltaPct === null)).toBe(true)
  })
})

describe('categoryDeepDive', () => {
  const now = new Date('2026-07-25T10:00:00.000Z')
  const txns: Transaction[] = [
    txn({ id: 'k1', merchant: 'Kopi Kenangan', category: 'Dining', amount: -38_000, date: '2026-07-18' }),
    txn({ id: 'k2', merchant: 'Kopi Kenangan', category: 'Dining', amount: -42_000, date: '2026-07-19' }),
    txn({ id: 'r1', merchant: 'Ichiran Ramen', category: 'Dining', amount: -231_800, date: '2026-07-10' }),
    txn({ id: 'g1', category: 'Groceries', amount: -600_000, date: '2026-07-05' }),
    txn({ id: 'jun-d', merchant: 'Kopi Kenangan', category: 'Dining', amount: -100_000, date: '2026-06-15' }), // prior period
  ]
  // buckets[0] = June, buckets[1] = July (current)
  const buckets = spendingBuckets(txns, fx, 'monthly', 2, now)

  it('aggregates period total, share, delta, and txn count for the category', () => {
    const dive = categoryDeepDive(txns, fx, 'Dining', buckets, 1)
    expect(dive.amount).toBe(38_000 + 42_000 + 231_800)
    expect(dive.txnCount).toBe(3)
    expect(dive.share).toBeCloseTo((dive.amount / (dive.amount + 600_000)) * 100, 6)
    // vs June's 100,000 -> a large increase
    expect(dive.deltaPct).toBeGreaterThan(0)
  })

  it('sorts merchants by total spend descending', () => {
    const dive = categoryDeepDive(txns, fx, 'Dining', buckets, 1)
    expect(dive.merchants[0]).toEqual({ name: 'Ichiran Ramen', count: 1, total: 231_800 })
    expect(dive.merchants[1]).toEqual({ name: 'Kopi Kenangan', count: 2, total: 80_000 })
  })

  it('returns zeros for a category with no spend in the active period', () => {
    const dive = categoryDeepDive(txns, fx, 'Subscriptions', buckets, 1)
    expect(dive.amount).toBe(0)
    expect(dive.share).toBe(0)
    expect(dive.merchants).toEqual([])
    expect(dive.txnCount).toBe(0)
  })

  it('returns a null delta when the active period is the first bucket (no prior period)', () => {
    const dive = categoryDeepDive(txns, fx, 'Dining', buckets, 0)
    expect(dive.deltaPct).toBeNull()
  })
})

describe('byCurrencyBreakdown', () => {
  const accounts: Account[] = [
    account({ id: 'idr-bank', currency: 'IDR', openingBalance: 50_000_000 }),
    account({ id: 'usd-bank', currency: 'USD', openingBalance: 1_000 }),
  ]
  const holdings: Holding[] = [
    holding({ id: 'gold', assetClass: 'Gold', priceCurrency: 'IDR', invested: 10_000_000, currentValue: 12_000_000 }),
    holding({ id: 'btc', assetClass: 'Crypto', quantity: 0.05, priceCurrency: 'USD', invested: 1_000, currentValue: 1_400 }),
  ]
  const cryptoUsd = (coinId: string) => (coinId === 'bitcoin' ? 30_000 : undefined)
  const txns: Transaction[] = []

  it('groups accounts and holdings by native currency with native + IDR totals', () => {
    const result = byCurrencyBreakdown(accounts, holdings, txns, fx, cryptoUsd)
    const idr = result.find((g) => g.currency === 'IDR')!
    // idr-bank balance 50,000,000 + gold holding 12,000,000
    expect(idr.nativeTotal).toBe(62_000_000)
    expect(idr.idrTotal).toBe(62_000_000)

    const usd = result.find((g) => g.currency === 'USD')!
    // usd-bank balance 1,000 + live btc value 0.05*30,000 = 1,500 -> native total 2,500
    expect(usd.nativeTotal).toBe(2_500)
    expect(usd.idrTotal).toBe(2_500 * 16_000)
  })

  it('shares sum to ~100, weighted by IDR value', () => {
    const result = byCurrencyBreakdown(accounts, holdings, txns, fx, cryptoUsd)
    const totalShare = result.reduce((sum, g) => sum + g.share, 0)
    expect(totalShare).toBeCloseTo(100, 6)
  })

  it('returns an empty array when there are no accounts or holdings', () => {
    expect(byCurrencyBreakdown([], [], [], fx, cryptoUsd)).toEqual([])
  })

  // I6 — a manual override must move BOTH the native and IDR totals together, and must bucket
  // by the currency the override is actually denominated in (not the holding's stale priceCurrency).
  it('a manual override moves the native total in step with the IDR total, instead of diverging', () => {
    const gold: Holding = holding({ id: 'antam-gold', assetClass: 'Gold', priceCurrency: 'IDR', invested: 10_000_000, currentValue: 30_000_000 })
    const overrideFor = (id: string) => (id === 'antam-gold' ? { id, key: id, kind: 'holding' as const, value: 50_000_000, currency: 'IDR' as const, setAt: 0 } : undefined)
    const result = byCurrencyBreakdown([], [gold], [], fx, cryptoUsd, overrideFor)
    const idr = result.find((g) => g.currency === 'IDR')!
    expect(idr.nativeTotal).toBe(50_000_000)
    expect(idr.idrTotal).toBe(50_000_000)
  })

  it('a manual override in a currency different from priceCurrency is bucketed under the OVERRIDE currency, not priceCurrency', () => {
    const gold: Holding = holding({ id: 'antam-gold', assetClass: 'Gold', priceCurrency: 'IDR', invested: 10_000_000, currentValue: 30_000_000 })
    const overrideFor = (id: string) => (id === 'antam-gold' ? { id, key: id, kind: 'holding' as const, value: 3_000, currency: 'USD' as const, setAt: 0 } : undefined)
    const result = byCurrencyBreakdown([], [gold], [], fx, cryptoUsd, overrideFor)
    expect(result.find((g) => g.currency === 'IDR')).toBeUndefined()
    const usd = result.find((g) => g.currency === 'USD')!
    expect(usd.nativeTotal).toBe(3_000)
    expect(usd.idrTotal).toBe(3_000 * 16_000)
  })
})

describe('categoriesToCsv', () => {
  it('renders a header row + one row per category, with a blank Change % for a null delta', () => {
    const rows: CategorySliceWithDelta[] = [
      { name: 'Groceries', color: '#2DD4BF', amount: 1_200_000, share: 60, deltaPct: 20 },
      { name: 'Dining', color: '#60A5FA', amount: 800_000, share: 40, deltaPct: null },
    ]
    const csv = categoriesToCsv(rows)
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe('Category,Amount (IDR),Share %,Change %')
    expect(lines[1]).toBe('Groceries,1200000,60.0,20.0')
    expect(lines[2]).toBe('Dining,800000,40.0,')
  })

  it("renders 'New' for the 'new' delta sentinel", () => {
    const rows: CategorySliceWithDelta[] = [{ name: 'Travel', color: '#F59E0B', amount: 500_000, share: 100, deltaPct: 'new' }]
    const csv = categoriesToCsv(rows)
    expect(csv.split('\r\n')[1]).toBe('Travel,500000,100.0,New')
  })
})
