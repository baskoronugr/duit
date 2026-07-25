import { describe, it, expect } from 'vitest'
import {
  spendingTrend,
  categoryBreakdown,
  budgetPerformance,
  portfolioAllocation,
  netWorthTrend,
  ownerComparison,
  cashFlowSankey,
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

  it("splits this-month spend per owner, counting shared expenses for both", () => {
    const result = ownerComparison(accounts, holdings, txns, fx, cryptoUsd, 2026, 6)
    const bas = result.find((o) => o.owner === 'Bas')!
    const tere = result.find((o) => o.owner === 'Tere')!
    // Bas: 200,000 (own) + 300,000 (shared) = 500,000
    expect(bas.spent).toBe(500_000)
    // Tere: 100,000 (own) + 300,000 (shared, though paid from Bas's account) = 400,000
    expect(tere.spent).toBe(400_000)
  })

  it('splits net worth per owner using only that owner\'s accounts/holdings', () => {
    const result = ownerComparison(accounts, holdings, txns, fx, cryptoUsd, 2026, 6)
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
