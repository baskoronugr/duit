import { describe, it, expect } from 'vitest'
import {
  cashOnHandIdr,
  debtIdr,
  holdingValue,
  portfolioTotals,
  netWorthIdr,
  monthlySpending,
  incomeThisMonthIdr,
  budgetsWithDerivedSpent,
} from './aggregates'
import type { Account, Transaction, Holding, BudgetCategory } from './mockData'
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
    owner: 'Bas',
    color: '#000000',
    ...overrides,
  }
}

describe('cashOnHandIdr', () => {
  it('sums liquid account types converted to IDR, excluding credit cards', () => {
    const accounts: Account[] = [
      account({ id: 'bank1', type: 'bank', currency: 'IDR', balance: 10_000_000 }),
      account({ id: 'pocket1', type: 'pocket', currency: 'IDR', balance: 5_000_000 }),
      account({ id: 'emoney1', type: 'emoney', currency: 'IDR', balance: 500_000 }),
      account({ id: 'cash1', type: 'cash', currency: 'IDR', balance: 200_000 }),
      account({ id: 'usdbank', type: 'bank', currency: 'USD', balance: 100 }),
      account({ id: 'cc1', type: 'credit_card', currency: 'IDR', balance: -2_000_000 }),
    ]
    // 10,000,000 + 5,000,000 + 500,000 + 200,000 + (100 * 16,000) = 17,300,000
    expect(cashOnHandIdr(accounts, fx)).toBe(17_300_000)
  })

  it('returns 0 for an empty account list', () => {
    expect(cashOnHandIdr([], fx)).toBe(0)
  })
})

describe('debtIdr', () => {
  it('sums abs(balance) for credit cards with negative balance, converted to IDR', () => {
    const accounts: Account[] = [
      account({ id: 'cc1', type: 'credit_card', currency: 'IDR', balance: -2_000_000 }),
      account({ id: 'cc2', type: 'credit_card', currency: 'IDR', balance: -500_000 }),
      account({ id: 'cc3', type: 'credit_card', currency: 'IDR', balance: 100_000 }), // positive, excluded
      account({ id: 'bank1', type: 'bank', currency: 'IDR', balance: 1_000_000 }), // not a credit card
    ]
    expect(debtIdr(accounts, fx)).toBe(2_500_000)
  })

  it('returns 0 when there are no credit card debts', () => {
    expect(debtIdr([account({ type: 'bank', balance: 1_000_000 })], fx)).toBe(0)
  })
})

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

describe('holdingValue', () => {
  it('uses the live crypto price when the resolver returns one', () => {
    const btc = holding({
      id: 'btc',
      assetClass: 'Crypto',
      quantity: 0.05,
      priceCurrency: 'USD',
      invested: 1_000,
      currentValue: 1_400, // stale stored value — should be ignored on the live path
    })
    const result = holdingValue(btc, fx, () => 30_000)
    // nativeUsd = 0.05 * 30,000 = 1,500; valueIdr = 1,500 * 16,000 = 24,000,000
    expect(result.valueIdr).toBe(24_000_000)
    expect(result.investedIdr).toBe(1_000 * 16_000)
    expect(result.gainIdr).toBe(24_000_000 - 16_000_000)
    expect(result.gainPercent).toBeCloseTo(50, 5)
    expect(result.live).toBe(true)
  })

  it('falls back to the stored currentValue when the resolver returns undefined', () => {
    const btc = holding({
      id: 'btc',
      assetClass: 'Crypto',
      quantity: 0.05,
      priceCurrency: 'USD',
      invested: 1_000,
      currentValue: 1_400,
    })
    const result = holdingValue(btc, fx, () => undefined)
    expect(result.valueIdr).toBe(1_400 * 16_000)
    expect(result.live).toBe(false)
  })

  it('always uses the stored value for non-crypto asset classes', () => {
    const gold = holding({
      id: 'antam',
      assetClass: 'Gold',
      priceCurrency: 'IDR',
      invested: 10_000_000,
      currentValue: 12_000_000,
    })
    const result = holdingValue(gold, fx, () => 99_999)
    expect(result.valueIdr).toBe(12_000_000)
    expect(result.investedIdr).toBe(10_000_000)
    expect(result.gainIdr).toBe(2_000_000)
    expect(result.gainPercent).toBeCloseTo(20, 5)
    expect(result.live).toBe(false)
  })

  it('reports gainPercent 0 when nothing was invested', () => {
    const h = holding({ invested: 0, currentValue: 500_000 })
    const result = holdingValue(h, fx, () => undefined)
    expect(result.gainPercent).toBe(0)
  })
})

describe('portfolioTotals and netWorthIdr', () => {
  const accounts: Account[] = [
    account({ id: 'bank1', type: 'bank', currency: 'IDR', balance: 10_000_000 }),
    account({ id: 'pocket1', type: 'pocket', currency: 'IDR', balance: 5_000_000 }),
    account({ id: 'emoney1', type: 'emoney', currency: 'IDR', balance: 500_000 }),
    account({ id: 'cash1', type: 'cash', currency: 'IDR', balance: 200_000 }),
    account({ id: 'usdbank', type: 'bank', currency: 'USD', balance: 100 }),
    account({ id: 'cc1', type: 'credit_card', currency: 'IDR', balance: -2_000_000 }),
    account({ id: 'cc2', type: 'credit_card', currency: 'IDR', balance: -500_000 }),
  ]
  const holdings: Holding[] = [
    holding({ id: 'antam', assetClass: 'Gold', priceCurrency: 'IDR', invested: 10_000_000, currentValue: 12_000_000 }),
    holding({ id: 'btc', assetClass: 'Crypto', quantity: 0.05, priceCurrency: 'USD', invested: 1_000, currentValue: 1_400 }),
  ]
  const cryptoUsd = (coinId: string) => (coinId === 'bitcoin' ? 30_000 : undefined)

  it('computes portfolio totals across mixed holdings', () => {
    // gold: value 12,000,000 invested 10,000,000 gain 2,000,000
    // btc (live): value 24,000,000 invested 16,000,000 gain 8,000,000
    const totals = portfolioTotals(holdings, fx, cryptoUsd)
    expect(totals.currentValueIdr).toBe(36_000_000)
    expect(totals.investedIdr).toBe(26_000_000)
    expect(totals.gainIdr).toBe(10_000_000)
    expect(totals.gainPercent).toBeCloseTo((10_000_000 / 26_000_000) * 100, 5)
  })

  it('computes net worth as cash minus debt plus portfolio value', () => {
    // cash: 17,300,000; debt: 2,500,000; portfolio value: 36,000,000
    expect(netWorthIdr(accounts, holdings, fx, cryptoUsd)).toBe(17_300_000 - 2_500_000 + 36_000_000)
  })

  it('portfolioTotals gainPercent is 0 when nothing invested', () => {
    const totals = portfolioTotals([], fx, cryptoUsd)
    expect(totals.gainPercent).toBe(0)
    expect(totals.currentValueIdr).toBe(0)
  })
})

function txn(overrides: Partial<Transaction>): Transaction {
  return {
    id: 't',
    merchant: 'Merchant',
    category: 'Other',
    categoryColor: '#000000',
    account: 'BCA Utama',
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

describe('monthlySpending / incomeThisMonthIdr / budgetsWithDerivedSpent', () => {
  const txns: Transaction[] = [
    txn({ id: 't1', category: 'Groceries', amount: -200_000, currency: 'IDR', date: '2026-07-05', type: 'expense' }),
    txn({ id: 't2', category: 'Dining', amount: -100_000, currency: 'IDR', date: '2026-07-06', type: 'expense' }),
    txn({ id: 't3', category: 'Groceries', amount: -800_000, currency: 'IDR', date: '2026-07-07', type: 'expense' }),
    txn({ id: 't4', category: 'Income', amount: 5_000_000, currency: 'IDR', date: '2026-07-01', type: 'income' }),
    txn({ id: 't5', category: 'Groceries', amount: -999_999, currency: 'IDR', date: '2026-06-01', type: 'expense' }), // out of month
    txn({ id: 't6', category: 'Misc', amount: -50_000, currency: 'IDR', date: '2026-07-08', type: 'expense' }), // not in budgets
  ]
  const budgets: BudgetCategory[] = [
    budget({ id: 'groceries', name: 'Groceries', color: '#2DD4BF', spent: 999, budget: 2_000_000 }),
    budget({ id: 'dining', name: 'Dining', color: '#60A5FA', spent: 999, budget: 500_000 }),
    budget({ id: 'transport', name: 'Transport', color: '#F472B6', spent: 999, budget: 300_000 }),
  ]

  it('computes spent/budget/percent and a sorted breakdown with matched colors', () => {
    const result = monthlySpending(txns, budgets, fx, 2026, 6)
    // spent: 200,000 (Groceries) + 100,000 (Dining) + 800,000 (Groceries) + 50,000 (Misc) = 1,150,000
    expect(result.spent).toBe(1_150_000)
    expect(result.budget).toBe(2_800_000)
    expect(result.percent).toBe(41) // round(1,150,000 / 2,800,000 * 100)

    expect(result.breakdown).toEqual([
      { name: 'Groceries', color: '#2DD4BF', amount: 1_000_000, percent: 87 },
      { name: 'Dining', color: '#60A5FA', amount: 100_000, percent: 9 },
      { name: 'Misc', color: '#8E8E99', amount: 50_000, percent: 4 },
    ])
  })

  it('excludes categories with zero spend from the breakdown', () => {
    const result = monthlySpending(txns, budgets, fx, 2026, 6)
    expect(result.breakdown.find((b) => b.name === 'Transport')).toBeUndefined()
  })

  it('returns 0 percent when total budget is 0', () => {
    const result = monthlySpending(txns, [], fx, 2026, 6)
    expect(result.budget).toBe(0)
    expect(result.percent).toBe(0)
  })

  it('sums income transactions for the given month', () => {
    expect(incomeThisMonthIdr(txns, fx, 2026, 6)).toBe(5_000_000)
  })

  it('returns 0 income for a month with no income transactions', () => {
    expect(incomeThisMonthIdr(txns, fx, 2025, 0)).toBe(0)
  })

  it('overrides spent per budget category from the ledger, leaving other fields untouched', () => {
    const result = budgetsWithDerivedSpent(budgets, txns, fx, 2026, 6)
    expect(result).toEqual([
      { ...budgets[0], spent: 1_000_000 },
      { ...budgets[1], spent: 100_000 },
      { ...budgets[2], spent: 0 },
    ])
  })

  it('honors an injected fx map (not the default) when converting a non-IDR transaction', () => {
    // Custom rate deliberately differs from the default USD:16,250 rate returned by getFxToIdr().
    const customFx: FxToIdr = { IDR: 1, USD: 20_000, JPY: 100, SGD: 12_000, CNY: 2_200 }
    const usdTxns: Transaction[] = [
      txn({ id: 'u1', category: 'Groceries', amount: -10, currency: 'USD', date: '2026-07-10', type: 'expense' }),
    ]
    const usdBudgets: BudgetCategory[] = [
      budget({ id: 'groceries', name: 'Groceries', color: '#2DD4BF', spent: 0, budget: 1_000_000 }),
    ]

    const spending = monthlySpending(usdTxns, usdBudgets, customFx, 2026, 6)
    // 10 USD * 20,000 = 200,000 IDR — proves customFx.USD (not the default 16,250) was used.
    expect(spending.spent).toBe(200_000)
    expect(spending.breakdown).toEqual([{ name: 'Groceries', color: '#2DD4BF', amount: 200_000, percent: 100 }])

    const derived = budgetsWithDerivedSpent(usdBudgets, usdTxns, customFx, 2026, 6)
    expect(derived).toEqual([{ ...usdBudgets[0], spent: 200_000 }])
  })
})
