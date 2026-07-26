import { describe, it, expect } from 'vitest'
import { computeSnapshot } from './snapshots'
import { netWorthIdr, cashOnHandIdr, debtIdr, portfolioTotals } from './aggregates'
import type { Account, Transaction, Holding } from './mockData'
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

const accounts: Account[] = [
  account({ id: 'bank1', type: 'bank', currency: 'IDR', openingBalance: 10_000_000 }),
  account({ id: 'cc1', type: 'credit_card', currency: 'IDR', openingBalance: -2_000_000 }),
]
const txns: Transaction[] = [txn({ accountId: 'bank1', type: 'expense', amount: -500_000 })]
const holdings: Holding[] = [
  holding({ id: 'antam', assetClass: 'Gold', priceCurrency: 'IDR', invested: 10_000_000, currentValue: 12_000_000 }),
  holding({ id: 'btc', assetClass: 'Crypto', quantity: 0.05, priceCurrency: 'USD', invested: 1_000, currentValue: 1_400 }),
]
const cryptoUsd = (coinId: string) => (coinId === 'bitcoin' ? 30_000 : undefined)

describe('computeSnapshot', () => {
  it('derives month/id from `now` and the four figures from the existing aggregates', () => {
    const now = new Date('2026-07-25T10:15:00.000Z')
    const snap = computeSnapshot(accounts, holdings, txns, fx, cryptoUsd, now)

    expect(snap.month).toBe('2026-07')
    expect(snap.id).toBe('2026-07')
    expect(snap.dateISO).toBe(now.toISOString())
    expect(snap.netWorthIdr).toBe(netWorthIdr(accounts, holdings, txns, fx, cryptoUsd))
    expect(snap.cashIdr).toBe(cashOnHandIdr(accounts, txns, fx))
    expect(snap.portfolioIdr).toBe(portfolioTotals(holdings, fx, cryptoUsd).currentValueIdr)
    expect(snap.investedIdr).toBe(portfolioTotals(holdings, fx, cryptoUsd).investedIdr)
    expect(snap.debtIdr).toBe(debtIdr(accounts, txns, fx))
    expect(typeof snap.recordedAt).toBe('number')
  })

  it('pads single-digit months so the id sorts and matches YYYY-MM', () => {
    const now = new Date('2026-01-05T00:00:00.000Z')
    const snap = computeSnapshot(accounts, holdings, txns, fx, cryptoUsd, now)
    expect(snap.id).toBe('2026-01')
    expect(snap.month).toBe('2026-01')
  })

  it('two calls in the same month produce the same id, so the upsert overwrites rather than duplicating', () => {
    const now1 = new Date('2026-07-01T00:00:00.000Z')
    const now2 = new Date('2026-07-30T23:59:00.000Z')
    const snap1 = computeSnapshot(accounts, holdings, txns, fx, cryptoUsd, now1)
    const snap2 = computeSnapshot(accounts, holdings, txns, fx, cryptoUsd, now2)
    expect(snap1.id).toBe(snap2.id)
    expect(snap1.month).toBe(snap2.month)
  })

  it('a call in a different month produces a different id', () => {
    const july = computeSnapshot(accounts, holdings, txns, fx, cryptoUsd, new Date('2026-07-15T00:00:00.000Z'))
    const august = computeSnapshot(accounts, holdings, txns, fx, cryptoUsd, new Date('2026-08-01T00:00:00.000Z'))
    expect(july.id).not.toBe(august.id)
  })
})
