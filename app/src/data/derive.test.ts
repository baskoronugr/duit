import { describe, it, expect } from 'vitest'
import { Wallet } from 'lucide-react'
import { toIdr, monthTotals, matchesOwner, subscriptionMonthlyIdr, spentByCategory, iconForCategory } from './derive'
import type { Transaction } from './mockData'

describe('toIdr', () => {
  it('converts USD to IDR using the mock FX rate', () => {
    expect(toIdr(10, 'USD')).toBe(10 * 16_250)
  })

  it('leaves IDR amounts unchanged', () => {
    expect(toIdr(50_000, 'IDR')).toBe(50_000)
  })

  it('uses an injected FX map instead of the cached/default one when provided', () => {
    const customFx = { IDR: 1, USD: 20_000, JPY: 1, SGD: 1, CNY: 1 }
    expect(toIdr(1, 'USD', customFx as never)).toBe(20_000)
  })

  it('falls back to ×1 for a currency missing from the injected map', () => {
    const customFx = { IDR: 1, USD: 20_000, JPY: 1, SGD: 1, CNY: 1 }
    expect(toIdr(5, 'UNKNOWN', customFx as never)).toBe(5)
  })
})

describe('monthTotals', () => {
  const txns: Transaction[] = [
    {
      id: 't1',
      merchant: 'Superindo',
      category: 'Groceries',
      categoryColor: '#2DD4BF',
      account: 'BCA Utama',
      accountId: 'bca-utama',
      amount: -100_000,
      currency: 'IDR',
      date: '2026-07-01',
      owner: 'Bas',
      source: 'manual',
      type: 'expense',
    },
    {
      id: 't2',
      merchant: 'Coffee Shop',
      category: 'Dining',
      categoryColor: '#F59E0B',
      account: 'BCA Utama',
      accountId: 'bca-utama',
      amount: -10,
      currency: 'USD',
      date: '2026-07-05',
      owner: 'Bas',
      source: 'manual',
      type: 'expense',
    },
    {
      id: 't3',
      merchant: 'Salary',
      category: 'Income',
      categoryColor: '#22C55E',
      account: 'BCA Utama',
      accountId: 'bca-utama',
      amount: 500_000,
      currency: 'IDR',
      date: '2026-07-10',
      owner: 'Tere',
      source: 'manual',
      type: 'income',
    },
    {
      id: 't4',
      merchant: 'Out of range',
      category: 'Groceries',
      categoryColor: '#2DD4BF',
      account: 'BCA Utama',
      accountId: 'bca-utama',
      amount: -999_999,
      currency: 'IDR',
      date: '2026-06-15',
      owner: 'Bas',
      source: 'manual',
      type: 'expense',
    },
  ]

  it('sums spent and income for the given month, ignoring other months', () => {
    // spent: 100_000 (IDR) + 162_500 (10 USD * 16_250) = 262_500
    // income: 500_000
    expect(monthTotals(txns, 2026, 6)).toEqual({ spent: 262_500, income: 500_000 })
  })

  it('returns zero totals for a month with no transactions', () => {
    expect(monthTotals(txns, 2025, 0)).toEqual({ spent: 0, income: 0 })
  })

  it('does not count a positive-amount transfer as income or spending', () => {
    const withTransfer: Transaction[] = [
      ...txns,
      {
        id: 't5',
        merchant: 'To savings pocket',
        category: 'Transfer',
        categoryColor: '#8E8E99',
        account: 'BCA Utama',
        accountId: 'bca-utama',
        amount: 250_000,
        currency: 'IDR',
        date: '2026-07-12',
        owner: 'Bas',
        source: 'manual',
        type: 'transfer',
      },
    ]
    // Same totals as without the transfer — it contributes 0 to both income and spent.
    expect(monthTotals(withTransfer, 2026, 6)).toEqual({ spent: 262_500, income: 500_000 })
  })
})

describe('matchesOwner', () => {
  const basOwned = { owner: 'Bas' }
  const tereOwned = { owner: 'Tere' }
  const basSharedTxn = { owner: 'Bas', shared: true }
  const tereSharedTxn = { owner: 'Tere', shared: true }
  const basNotShared = { owner: 'Bas', shared: false }

  it('"All" shows every transaction regardless of owner or shared flag', () => {
    expect(matchesOwner(basOwned, 'All')).toBe(true)
    expect(matchesOwner(tereOwned, 'All')).toBe(true)
    expect(matchesOwner(basSharedTxn, 'All')).toBe(true)
  })

  it('Bas sees his own transactions plus shared ones', () => {
    expect(matchesOwner(basOwned, 'Bas')).toBe(true)
    expect(matchesOwner(tereSharedTxn, 'Bas')).toBe(true)
  })

  it('Tere does NOT see Bas non-shared transactions', () => {
    expect(matchesOwner(basOwned, 'Tere')).toBe(false)
    expect(matchesOwner(basNotShared, 'Tere')).toBe(false)
  })

  it('both people see a shared transaction', () => {
    expect(matchesOwner(basSharedTxn, 'Bas')).toBe(true)
    expect(matchesOwner(basSharedTxn, 'Tere')).toBe(true)
  })
})

describe('subscriptionMonthlyIdr', () => {
  it('returns the full IDR amount for a monthly subscription', () => {
    expect(subscriptionMonthlyIdr({ amount: 186_000, currency: 'IDR', cadence: 'monthly' })).toBe(186_000)
  })

  it('divides the IDR-converted amount by 12 for an annual subscription', () => {
    expect(subscriptionMonthlyIdr({ amount: 1_200_000, currency: 'IDR', cadence: 'annual' })).toBe(100_000)
  })

  it('divides the IDR-converted amount by 3 for a quarterly subscription (I4)', () => {
    // A Rp 900,000/quarter subscription is Rp 300,000/month run-rate, not the full 900,000.
    expect(subscriptionMonthlyIdr({ amount: 900_000, currency: 'IDR', cadence: 'quarterly' })).toBe(300_000)
  })

  it('converts currency before applying the cadence divisor', () => {
    // 12 USD * 16,250 = 195,000; annual -> /12 = 16,250
    expect(subscriptionMonthlyIdr({ amount: 12, currency: 'USD', cadence: 'annual' })).toBe(16_250)
  })

  it('uses an injected FX map instead of the cached/default one when provided', () => {
    const customFx = { IDR: 1, USD: 20_000, JPY: 1, SGD: 1, CNY: 1 }
    expect(subscriptionMonthlyIdr({ amount: 1, currency: 'USD', cadence: 'monthly' }, customFx as never)).toBe(20_000)
  })
})

describe('spentByCategory', () => {
  function txn(overrides: Partial<Transaction>): Transaction {
    return {
      id: 't',
      merchant: 'Merchant',
      category: 'Other',
      categoryColor: '#000000',
      account: 'BCA Utama',
      accountId: 'bca-utama',
      amount: -100_000,
      currency: 'IDR',
      date: '2026-07-10',
      owner: 'Bas',
      source: 'manual',
      type: 'expense',
      ...overrides,
    }
  }

  it('sums a legacy "Subscription" expense under the canonical "Subscriptions" key', () => {
    const txns: Transaction[] = [
      txn({ id: 't1', category: 'Subscription', amount: -186_000 }),
      txn({ id: 't2', category: 'Subscriptions', amount: -54_990 }),
    ]
    expect(spentByCategory(txns, 2026, 6)).toEqual({ Subscriptions: 240_990 })
  })

  it('keeps unrelated categories separate', () => {
    const txns: Transaction[] = [
      txn({ id: 't1', category: 'Groceries', amount: -100_000 }),
      txn({ id: 't2', category: 'Dining', amount: -50_000 }),
    ]
    expect(spentByCategory(txns, 2026, 6)).toEqual({ Groceries: 100_000, Dining: 50_000 })
  })

  it('folds a receipt filed under the drifted "Home" name into the "Household" envelope (I2)', () => {
    const txns: Transaction[] = [
      txn({ id: 't1', category: 'Home', amount: -850_000 }),
      txn({ id: 't2', category: 'Household', amount: -100_000 }),
    ]
    expect(spentByCategory(txns, 2026, 6)).toEqual({ Household: 950_000 })
  })

  it('folds "Utilities" and "Fun" spend into their canonical envelopes (I2)', () => {
    const txns: Transaction[] = [
      txn({ id: 't1', category: 'Utilities', amount: -120_000 }),
      txn({ id: 't2', category: 'Fun', amount: -75_000 }),
    ]
    expect(spentByCategory(txns, 2026, 6)).toEqual({ Household: 120_000, Other: 75_000 })
  })
})

describe('iconForCategory', () => {
  it('resolves the icon for a legacy category name via canonicalCategory fallback', () => {
    expect(iconForCategory('Subscription')).toBe(iconForCategory('Subscriptions'))
  })

  it('falls back to the generic wallet icon for a totally unknown category', () => {
    expect(iconForCategory('Nonexistent')).toBe(Wallet)
  })
})
