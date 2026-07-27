import { describe, it, expect } from 'vitest'
import {
  txnDelta,
  accountBalance,
  cashOnHandIdr,
  debtIdr,
  moneyMap,
  holdingValue,
  portfolioTotals,
  netWorthIdr,
  monthlySpending,
  budgetEnvelopePace,
  incomeThisMonthIdr,
  budgetsWithDerivedSpent,
  goalSaved,
  savingsPlan,
  creditCardUsage,
} from './aggregates'
import type { Account, Transaction, Holding, BudgetCategory, Goal } from './mockData'
import type { FxToIdr, PriceOverride } from './prices'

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

describe('txnDelta', () => {
  it('expense: reduces the balance of the account it hit, 0 for other accounts', () => {
    const t = txn({ type: 'expense', accountId: 'a', amount: -50_000 })
    expect(txnDelta(t, 'a')).toBe(-50_000)
    expect(txnDelta(t, 'b')).toBe(0)
  })

  it('income: increases the balance of the account it hit, 0 for other accounts', () => {
    const t = txn({ type: 'income', accountId: 'a', amount: 200_000 })
    expect(txnDelta(t, 'a')).toBe(200_000)
    expect(txnDelta(t, 'b')).toBe(0)
  })

  it('transfer: source loses the amount, destination gains it, others unaffected', () => {
    const t = txn({ type: 'transfer', accountId: 'a', toAccountId: 'b', amount: 100_000 })
    expect(txnDelta(t, 'a')).toBe(-100_000)
    expect(txnDelta(t, 'b')).toBe(100_000)
    expect(txnDelta(t, 'c')).toBe(0)
  })
})

describe('accountBalance', () => {
  it('opening balance plus one expense plus one income', () => {
    const a = account({ id: 'a', openingBalance: 1_000_000 })
    const txns: Transaction[] = [
      txn({ accountId: 'a', type: 'expense', amount: -200_000 }),
      txn({ accountId: 'a', type: 'income', amount: 500_000 }),
    ]
    // 1,000,000 + 500,000 - 200,000 = 1,300,000
    expect(accountBalance(a, txns)).toBe(1_300_000)
  })

  it('a two-legged transfer: source account loses the amount, destination gains it', () => {
    const source = account({ id: 'src', openingBalance: 1_000_000 })
    const dest = account({ id: 'dst', openingBalance: 200_000 })
    const txns: Transaction[] = [txn({ type: 'transfer', accountId: 'src', toAccountId: 'dst', amount: 300_000 })]
    expect(accountBalance(source, txns)).toBe(700_000)
    expect(accountBalance(dest, txns)).toBe(500_000)
  })

  it('credit card: negative opening balance, an expense, then a payment (transfer in) nets correctly', () => {
    const card = account({ id: 'cc', type: 'credit_card', openingBalance: -1_000_000 })
    const checking = account({ id: 'chk', openingBalance: 5_000_000 })
    const txns: Transaction[] = [
      txn({ accountId: 'cc', type: 'expense', amount: -300_000 }),
      txn({ type: 'transfer', accountId: 'chk', toAccountId: 'cc', amount: 800_000 }),
    ]
    // -1,000,000 - 300,000 + 800,000 = -500,000
    expect(accountBalance(card, txns)).toBe(-500_000)
    // checking pays out the transfer: 5,000,000 - 800,000 = 4,200,000
    expect(accountBalance(checking, txns)).toBe(4_200_000)
  })

  it('a same-currency non-IDR transfer records the correct currency and produces the correct balance on both legs (C1)', () => {
    // Two USD accounts — the transfer transaction itself is denominated in USD (not a hardcoded
    // IDR), and txnDelta subtracts/adds that same USD amount to both legs so neither balance is
    // corrupted by an implicit FX conversion.
    const usdSource = account({ id: 'usd-src', currency: 'USD', openingBalance: 3_920.4 })
    const usdDest = account({ id: 'usd-dst', currency: 'USD', openingBalance: 500 })
    const transferTxn: Transaction = txn({
      id: 'xfer',
      type: 'transfer',
      accountId: 'usd-src',
      toAccountId: 'usd-dst',
      amount: 200,
      currency: 'USD',
    })
    expect(transferTxn.currency).toBe('USD')
    expect(accountBalance(usdSource, [transferTxn])).toBeCloseTo(3_720.4)
    expect(accountBalance(usdDest, [transferTxn])).toBeCloseTo(700)
  })
})

describe('creditCardUsage', () => {
  it('computes percent used and remaining headroom for a normal limit', () => {
    const usage = creditCardUsage(-2_400_000, 25_000_000)
    expect(usage).not.toBeNull()
    expect(usage!.percent).toBeCloseTo(9.6)
    expect(usage!.available).toBe(22_600_000)
  })

  it('returns null (not Infinity%) when creditLimit is 0', () => {
    expect(creditCardUsage(-2_400_000, 0)).toBeNull()
  })

  it('returns null (not NaN%) when creditLimit is undefined', () => {
    expect(creditCardUsage(0, undefined)).toBeNull()
  })

  it('returns null for a negative limit', () => {
    expect(creditCardUsage(-1000, -5)).toBeNull()
  })

  it('percent can exceed 100 when overspent, and available goes negative', () => {
    const usage = creditCardUsage(-30_000_000, 25_000_000)
    expect(usage!.percent).toBeCloseTo(120)
    expect(usage!.available).toBe(-5_000_000)
  })
})

describe('cashOnHandIdr', () => {
  it('sums liquid account types converted to IDR, excluding credit cards', () => {
    const accounts: Account[] = [
      account({ id: 'bank1', type: 'bank', currency: 'IDR', openingBalance: 9_000_000 }),
      account({ id: 'pocket1', type: 'pocket', currency: 'IDR', openingBalance: 5_000_000 }),
      account({ id: 'emoney1', type: 'emoney', currency: 'IDR', openingBalance: 500_000 }),
      account({ id: 'cash1', type: 'cash', currency: 'IDR', openingBalance: 200_000 }),
      account({ id: 'usdbank', type: 'bank', currency: 'USD', openingBalance: 100 }),
      account({ id: 'cc1', type: 'credit_card', currency: 'IDR', openingBalance: -2_000_000 }),
    ]
    const txns: Transaction[] = [txn({ accountId: 'bank1', type: 'income', amount: 1_000_000 })]
    // bank1 derived: 9,000,000 + 1,000,000 = 10,000,000
    // 10,000,000 + 5,000,000 + 500,000 + 200,000 + (100 * 16,000) = 17,300,000
    expect(cashOnHandIdr(accounts, txns, fx)).toBe(17_300_000)
  })

  it('returns 0 for an empty account list', () => {
    expect(cashOnHandIdr([], [], fx)).toBe(0)
  })
})

describe('moneyMap', () => {
  it("totalIdr always equals cashOnHandIdr — the Accounts page total can never disagree with the Dashboard's cash figure", () => {
    const accounts: Account[] = [
      account({ id: 'bca-utama', type: 'bank', currency: 'IDR', openingBalance: 13_867_500 }),
      account({ id: 'bca-emergency', type: 'pocket', currency: 'IDR', openingBalance: 38_500_000, parentId: 'bca-utama' }),
      account({ id: 'usd-savings', type: 'bank', currency: 'USD', openingBalance: 100 }),
      account({ id: 'bca-visa', type: 'credit_card', currency: 'IDR', openingBalance: -1_000_000 }),
    ]
    const txns: Transaction[] = [txn({ accountId: 'bca-utama', type: 'income', amount: 500_000 })]
    expect(moneyMap(accounts, txns, fx).totalIdr).toBe(cashOnHandIdr(accounts, txns, fx))
  })

  it('nests a pocket under its parent account and excludes credit cards from entries', () => {
    const accounts: Account[] = [
      account({ id: 'bca-utama', type: 'bank', currency: 'IDR', openingBalance: 10_000_000 }),
      account({ id: 'bca-emergency', type: 'pocket', currency: 'IDR', openingBalance: 5_000_000, parentId: 'bca-utama' }),
      account({ id: 'bca-visa', type: 'credit_card', currency: 'IDR', openingBalance: -1_000_000 }),
    ]
    const { entries } = moneyMap(accounts, [], fx)
    expect(entries).toHaveLength(1)
    expect(entries[0].account.id).toBe('bca-utama')
    expect(entries[0].balance).toBe(10_000_000)
    expect(entries[0].pockets).toHaveLength(1)
    expect(entries[0].pockets[0].account.id).toBe('bca-emergency')
    expect(entries[0].pockets[0].balance).toBe(5_000_000)
  })

  it('a pocket whose parent got filtered out (e.g. by owner) surfaces as its own top-level entry', () => {
    // bca-utama (the parent) is deliberately absent from this list.
    const accounts: Account[] = [
      account({ id: 'bca-emergency', type: 'pocket', currency: 'IDR', openingBalance: 5_000_000, parentId: 'bca-utama' }),
    ]
    const { entries } = moneyMap(accounts, [], fx)
    expect(entries).toHaveLength(1)
    expect(entries[0].account.id).toBe('bca-emergency')
    expect(entries[0].pockets).toHaveLength(0)
  })

  it('converts a non-IDR account balance to IDR for balanceIdr', () => {
    const accounts: Account[] = [account({ id: 'usd-savings', type: 'bank', currency: 'USD', openingBalance: 100 })]
    const { entries } = moneyMap(accounts, [], fx)
    expect(entries[0].balance).toBe(100)
    expect(entries[0].balanceIdr).toBe(100 * 16_000)
  })

  it('returns no entries and a 0 total for an empty account list', () => {
    const result = moneyMap([], [], fx)
    expect(result.entries).toEqual([])
    expect(result.totalIdr).toBe(0)
  })
})

describe('debtIdr', () => {
  it('sums abs(derived balance) for credit cards with negative balance, converted to IDR', () => {
    const accounts: Account[] = [
      account({ id: 'cc1', type: 'credit_card', currency: 'IDR', openingBalance: -1_500_000 }),
      account({ id: 'cc2', type: 'credit_card', currency: 'IDR', openingBalance: -500_000 }),
      account({ id: 'cc3', type: 'credit_card', currency: 'IDR', openingBalance: 100_000 }), // positive, excluded
      account({ id: 'bank1', type: 'bank', currency: 'IDR', openingBalance: 1_000_000 }), // not a credit card
    ]
    // cc1 derived: -1,500,000 - 500,000 (expense) = -2,000,000
    const txns: Transaction[] = [txn({ accountId: 'cc1', type: 'expense', amount: -500_000 })]
    expect(debtIdr(accounts, txns, fx)).toBe(2_500_000)
  })

  it('returns 0 when there are no credit card debts', () => {
    expect(debtIdr([account({ type: 'bank', openingBalance: 1_000_000 })], [], fx)).toBe(0)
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

  it('degrades gracefully for a crypto holding with a symbol not in CRYPTO_IDS — falls back to the stored currentValue, never zero, never live', () => {
    const unmapped = holding({
      id: 'not-a-real-symbol',
      assetClass: 'Crypto',
      quantity: 10,
      priceCurrency: 'USD',
      invested: 500,
      currentValue: 900,
    })
    // Even a resolver that would happily price *any* coin id can't help here — the id never
    // resolves to a coinId in the first place, so the live branch is never reached.
    const result = holdingValue(unmapped, fx, () => 99_999)
    expect(result.valueIdr).toBe(900 * 16_000)
    expect(result.valueIdr).not.toBe(0)
    expect(result.live).toBe(false)
  })
})

function priceOverride(overrides: Partial<PriceOverride> = {}): PriceOverride {
  return { id: 'h', key: 'h', kind: 'holding', value: 0, currency: 'IDR', setAt: Date.now(), ...overrides }
}

describe('holdingValue resolution order: manual override > live feed > stored fallback', () => {
  it('a manual override wins over a fresh live crypto price', () => {
    const btc = holding({
      id: 'btc',
      assetClass: 'Crypto',
      quantity: 0.05,
      priceCurrency: 'USD',
      invested: 1_000,
      currentValue: 1_400,
    })
    const override = priceOverride({ id: 'btc', key: 'btc', value: 999_000_000, currency: 'IDR' })
    // cryptoUsd would happily resolve a live price (30,000) here — the override must still win.
    const result = holdingValue(btc, fx, () => 30_000, () => override)
    expect(result.valueIdr).toBe(999_000_000)
    expect(result.source).toBe('manual')
    expect(result.live).toBe(false)
    expect(result.overrideSetAt).toBe(override.setAt)
  })

  it('live feed wins over the stored currentValue fallback when there is no override', () => {
    const btc = holding({
      id: 'btc',
      assetClass: 'Crypto',
      quantity: 0.05,
      priceCurrency: 'USD',
      invested: 1_000,
      currentValue: 1_400,
    })
    const result = holdingValue(btc, fx, () => 30_000, () => undefined)
    expect(result.source).toBe('live')
    expect(result.live).toBe(true)
    expect(result.valueIdr).toBe(0.05 * 30_000 * 16_000)
  })

  it('falls back to the stored currentValue when there is no override and no live price (e.g. Gold)', () => {
    const antam = holding({ id: 'antam', assetClass: 'Gold', priceCurrency: 'IDR', invested: 10_000_000, currentValue: 12_000_000 })
    const result = holdingValue(antam, fx, () => undefined, () => undefined)
    expect(result.source).toBe('fallback')
    expect(result.valueIdr).toBe(12_000_000)
    expect(result.overrideSetAt).toBeNull()
  })

  it('an override on a non-crypto holding (Gold/Stocks/Reksadana) is valued in the override currency, converted to IDR', () => {
    const bbca = holding({ id: 'bbca', assetClass: 'Stocks', priceCurrency: 'IDR', invested: 3_600_000, currentValue: 4_120_000 })
    const override = priceOverride({ id: 'bbca', key: 'bbca', value: 200, currency: 'USD' })
    const result = holdingValue(bbca, fx, () => undefined, () => override)
    expect(result.valueIdr).toBe(200 * 16_000)
    expect(result.source).toBe('manual')
  })

  it('clearing an override (resolver now returns undefined) falls back correctly to the live feed', () => {
    const btc = holding({ id: 'btc', assetClass: 'Crypto', quantity: 0.05, priceCurrency: 'USD', invested: 1_000, currentValue: 1_400 })
    const withOverride = holdingValue(btc, fx, () => 30_000, () => priceOverride({ id: 'btc', key: 'btc', value: 1, currency: 'IDR' }))
    expect(withOverride.source).toBe('manual')

    const cleared = holdingValue(btc, fx, () => 30_000, () => undefined)
    expect(cleared.source).toBe('live')
    expect(cleared.valueIdr).toBe(0.05 * 30_000 * 16_000)
  })

  it('clearing an override on a non-crypto holding falls back to the stored currentValue', () => {
    const antam = holding({ id: 'antam', assetClass: 'Gold', priceCurrency: 'IDR', invested: 10_000_000, currentValue: 12_000_000 })
    const cleared = holdingValue(antam, fx, () => undefined, () => undefined)
    expect(cleared.source).toBe('fallback')
    expect(cleared.valueIdr).toBe(12_000_000)
  })

  it('defaults to no override (production default resolver reads an empty in-memory cache in tests)', () => {
    const antam = holding({ id: 'antam', assetClass: 'Gold', priceCurrency: 'IDR', invested: 10_000_000, currentValue: 12_000_000 })
    const result = holdingValue(antam, fx, () => undefined)
    expect(result.source).toBe('fallback')
  })
})

// I6 — nativeValue/nativeCurrency must follow the SAME resolution order as valueIdr, so a
// caller building a "native total" alongside an "IDR total" (e.g. byCurrencyBreakdown) can never
// have the two describe different things.
describe('holdingValue native value/currency track the resolved source, not the stale stored fields', () => {
  it('fallback: native value/currency are the stored currentValue/priceCurrency', () => {
    const antam = holding({ id: 'antam', assetClass: 'Gold', priceCurrency: 'IDR', invested: 10_000_000, currentValue: 12_000_000 })
    const result = holdingValue(antam, fx, () => undefined, () => undefined)
    expect(result.nativeValue).toBe(12_000_000)
    expect(result.nativeCurrency).toBe('IDR')
  })

  it('live: native value/currency are the live USD price, not the stored currentValue/priceCurrency', () => {
    const btc = holding({ id: 'btc', assetClass: 'Crypto', quantity: 0.05, priceCurrency: 'USD', invested: 1_000, currentValue: 1_400 })
    const result = holdingValue(btc, fx, () => 30_000, () => undefined)
    expect(result.nativeValue).toBe(0.05 * 30_000)
    expect(result.nativeCurrency).toBe('USD')
  })

  it('manual override: native value/currency are the OVERRIDE\'s value/currency, not the stored currentValue/priceCurrency', () => {
    const antam = holding({ id: 'antam', assetClass: 'Gold', priceCurrency: 'IDR', invested: 10_000_000, currentValue: 30_000_000 })
    const override = priceOverride({ id: 'antam', key: 'antam', value: 50_000_000, currency: 'IDR' })
    const result = holdingValue(antam, fx, () => undefined, () => override)
    expect(result.nativeValue).toBe(50_000_000)
    expect(result.nativeCurrency).toBe('IDR')
    // And the two totals now agree instead of diverging (30,000,000 vs 50,000,000).
    expect(result.nativeValue).toBe(result.valueIdr)
  })

  it('manual override in a DIFFERENT currency than priceCurrency: native currency follows the override, not priceCurrency', () => {
    const antam = holding({ id: 'antam', assetClass: 'Gold', priceCurrency: 'IDR', invested: 10_000_000, currentValue: 30_000_000 })
    const override = priceOverride({ id: 'antam', key: 'antam', value: 3_000, currency: 'USD' })
    const result = holdingValue(antam, fx, () => undefined, () => override)
    expect(result.nativeCurrency).toBe('USD')
    expect(result.nativeValue).toBe(3_000)
  })
})

describe('portfolioTotals with a holding override', () => {
  it('an override changes the portfolio total immediately', () => {
    const holdings: Holding[] = [
      holding({ id: 'antam', assetClass: 'Gold', priceCurrency: 'IDR', invested: 10_000_000, currentValue: 12_000_000 }),
    ]
    const without = portfolioTotals(holdings, fx, () => undefined, () => undefined)
    expect(without.currentValueIdr).toBe(12_000_000)

    const withOverride = portfolioTotals(holdings, fx, () => undefined, (id) =>
      id === 'antam' ? priceOverride({ id: 'antam', key: 'antam', value: 50_000_000, currency: 'IDR' }) : undefined
    )
    expect(withOverride.currentValueIdr).toBe(50_000_000)
  })
})

describe('portfolioTotals and netWorthIdr', () => {
  const accounts: Account[] = [
    account({ id: 'bank1', type: 'bank', currency: 'IDR', openingBalance: 10_000_000 }),
    account({ id: 'pocket1', type: 'pocket', currency: 'IDR', openingBalance: 5_000_000 }),
    account({ id: 'emoney1', type: 'emoney', currency: 'IDR', openingBalance: 500_000 }),
    account({ id: 'cash1', type: 'cash', currency: 'IDR', openingBalance: 200_000 }),
    account({ id: 'usdbank', type: 'bank', currency: 'USD', openingBalance: 100 }),
    account({ id: 'cc1', type: 'credit_card', currency: 'IDR', openingBalance: -2_000_000 }),
    account({ id: 'cc2', type: 'credit_card', currency: 'IDR', openingBalance: -500_000 }),
  ]
  const txns: Transaction[] = []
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
    expect(netWorthIdr(accounts, holdings, txns, fx, cryptoUsd)).toBe(17_300_000 - 2_500_000 + 36_000_000)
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

describe('budgetEnvelopePace', () => {
  // Fixed "now": 15 Jul 2026 — 15 days elapsed, 16 remaining in a 31-day month.
  const now = new Date(2026, 6, 15)

  it('projects month-end spend from the elapsed-day run rate and computes days left', () => {
    const result = budgetEnvelopePace(5_000_000, 10_000_000, 2026, 6, now)
    // run rate: 5,000,000 / 15 days * 31 days = 10,333,333.33 -> rounds to 10,333,333
    expect(result).toEqual({ daysLeft: 16, projectedIdr: 10_333_333, overBudget: true })
  })

  it('flags under budget when the projected total stays below budget', () => {
    const result = budgetEnvelopePace(1_000_000, 10_000_000, 2026, 6, now)
    expect(result?.overBudget).toBe(false)
  })

  it('returns null for a past month — pace projection is meaningless once the month is over', () => {
    expect(budgetEnvelopePace(5_000_000, 10_000_000, 2026, 5, now)).toBeNull()
  })

  it('returns null for a future month — nothing to project yet', () => {
    expect(budgetEnvelopePace(0, 10_000_000, 2026, 7, now)).toBeNull()
  })

  it('projects from a single day of spend on the first day of the month', () => {
    const firstDay = new Date(2026, 6, 1)
    const result = budgetEnvelopePace(50_000, 10_000_000, 2026, 6, firstDay)
    // run rate: 50,000 / 1 day * 31 days = 1,550,000
    expect(result).toEqual({ daysLeft: 30, projectedIdr: 1_550_000, overBudget: false })
  })

  it('treats a zero budget as never over (no target to exceed)', () => {
    const result = budgetEnvelopePace(5_000_000, 0, 2026, 6, now)
    expect(result?.overBudget).toBe(false)
  })
})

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

describe('goalSaved', () => {
  it('manual: returns the stored saved value', () => {
    const g = goal({ backing: 'manual', saved: 4_200_000 })
    expect(goalSaved(g, [g], [], [], 0, fx)).toBe(4_200_000)
  })

  it('pocket: returns the derived pocket account balance converted to IDR', () => {
    const pocket = account({ id: 'jago-trip', type: 'pocket', currency: 'IDR', openingBalance: 18_800_000 })
    const g = goal({ backing: 'pocket', pocketAccountId: 'jago-trip', saved: 999 })
    const txns: Transaction[] = [txn({ accountId: 'jago-trip', type: 'income', amount: 200_000 })]
    // derived: 18,800,000 + 200,000 = 19,000,000
    expect(goalSaved(g, [g], [pocket], txns, 0, fx)).toBe(19_000_000)
  })

  it('pocket: applies fx conversion for a non-IDR pocket account', () => {
    const pocket = account({ id: 'usd-pocket', type: 'pocket', currency: 'USD', openingBalance: 100 })
    const g = goal({ backing: 'pocket', pocketAccountId: 'usd-pocket' })
    expect(goalSaved(g, [g], [pocket], [], 0, fx)).toBe(100 * 16_000)
  })

  it('pocket: returns 0 when the pocketAccountId does not resolve', () => {
    const g = goal({ backing: 'pocket', pocketAccountId: 'missing', saved: 999 })
    expect(goalSaved(g, [g], [], [], 0, fx)).toBe(0)
  })

  it('portfolio: returns the weighted share among portfolio-backed goals only', () => {
    const g1 = goal({ id: 'g1', backing: 'portfolio', weight: 30 })
    const g2 = goal({ id: 'g2', backing: 'portfolio', weight: 70 })
    const g3 = goal({ id: 'g3', backing: 'manual', weight: 100, saved: 1 }) // excluded from denominator
    const allGoals = [g1, g2, g3]
    // portfolioValueIdr = 100,000,000; g1 share = 30/100 * 100,000,000 = 30,000,000
    expect(goalSaved(g1, allGoals, [], [], 100_000_000, fx)).toBe(30_000_000)
    // g2 share = 70/100 * 100,000,000 = 70,000,000
    expect(goalSaved(g2, allGoals, [], [], 100_000_000, fx)).toBe(70_000_000)
  })

  it('portfolio: guards divide-by-zero when there are no portfolio-backed goals', () => {
    const g1 = goal({ id: 'g1', backing: 'portfolio', weight: 30 })
    const manualOnly = goal({ id: 'g2', backing: 'manual', weight: 70 })
    expect(goalSaved(g1, [manualOnly], [], [], 100_000_000, fx)).toBe(0)
  })
})

describe('savingsPlan', () => {
  it('splits the savings pot proportional to weight, summing to incomeIdr * rate%', () => {
    const g1 = goal({ id: 'g1', weight: 30 })
    const g2 = goal({ id: 'g2', weight: 45 })
    const g3 = goal({ id: 'g3', weight: 25 })
    const plan = savingsPlan([g1, g2, g3], 41_300_000, 20)
    // pot = 41,300,000 * 0.2 = 8,260,000
    expect(plan).toEqual([
      { goalId: 'g1', monthlyTarget: 0.3 * 8_260_000 },
      { goalId: 'g2', monthlyTarget: 0.45 * 8_260_000 },
      { goalId: 'g3', monthlyTarget: 0.25 * 8_260_000 },
    ])
    const sum = plan.reduce((s, p) => s + p.monthlyTarget, 0)
    expect(sum).toBeCloseTo(8_260_000, 6)
  })

  it('defaults rate to 20%', () => {
    const g1 = goal({ id: 'g1', weight: 100 })
    const plan = savingsPlan([g1], 10_000_000)
    expect(plan).toEqual([{ goalId: 'g1', monthlyTarget: 2_000_000 }])
  })

  it('guards divide-by-zero: all targets are 0 when total weight is 0', () => {
    const g1 = goal({ id: 'g1', weight: 0 })
    const g2 = goal({ id: 'g2', weight: 0 })
    const plan = savingsPlan([g1, g2], 10_000_000, 20)
    expect(plan).toEqual([
      { goalId: 'g1', monthlyTarget: 0 },
      { goalId: 'g2', monthlyTarget: 0 },
    ])
  })

  it('returns an empty array for an empty goal list', () => {
    expect(savingsPlan([], 10_000_000)).toEqual([])
  })
})
