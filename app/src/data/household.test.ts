import { describe, it, expect } from 'vitest'
import {
  ownerHousehold,
  sharedSummary,
  netWorthContributionSplit,
  goalsByOwner,
  settleAccounts,
  buildSettleTransaction,
  settlementPeriodKey,
} from './household'
import type { Account, Transaction, Holding, Goal } from './mockData'
import type { FxToIdr } from './prices'

const fx: FxToIdr = { IDR: 1, USD: 16_000, JPY: 100, SGD: 12_000, CNY: 2_200 }
const cryptoUsd = () => undefined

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

function goal(overrides: Partial<Goal>): Goal {
  return {
    id: 'g',
    name: 'Goal',
    owner: 'Bas',
    weight: 0,
    target: 0,
    saved: 0,
    currency: 'IDR',
    status: 'on-track',
    statusText: '',
    color: '#000000',
    backing: 'manual',
    ...overrides,
  }
}

describe('ownerHousehold', () => {
  const accounts: Account[] = [
    account({ id: 'bas-bank', owner: 'Bas', type: 'bank' }),
    account({ id: 'bas-pocket', owner: 'Bas', type: 'pocket' }),
    account({ id: 'bas-card', owner: 'Bas', type: 'credit_card' }),
    account({ id: 'tere-bank', owner: 'Tere', type: 'bank' }),
  ]
  const txns: Transaction[] = [
    txn({ id: 'bas-income', owner: 'Bas', accountId: 'bas-bank', amount: 10_000_000, type: 'income', date: '2026-07-05' }),
    txn({ id: 'bas-exp', owner: 'Bas', accountId: 'bas-bank', amount: -4_000_000, category: 'Groceries', date: '2026-07-06' }),
    txn({ id: 'bas-shared', owner: 'Bas', accountId: 'bas-bank', amount: -1_000_000, category: 'Dining', date: '2026-07-07', shared: true }),
    txn({ id: 'tere-exp', owner: 'Tere', accountId: 'tere-bank', amount: -500_000, category: 'Transport', date: '2026-07-08' }),
  ]
  const goals: Goal[] = []

  it('counts non-card accounts and credit cards separately', () => {
    const bas = ownerHousehold('Bas', accounts, [], goals, txns, fx, cryptoUsd, 0, 2026, 6)
    expect(bas.accountCount).toBe(2)
    expect(bas.cardCount).toBe(1)
  })

  it("includes the owner's holdings in net worth share, using the same attribution as Dashboard/ownerComparison", () => {
    const holdings: Holding[] = [
      holding({ id: 'bas-gold', owner: 'Bas', assetClass: 'Gold', priceCurrency: 'IDR', invested: 1_000_000, currentValue: 1_200_000 }),
      holding({ id: 'tere-reksa', owner: 'Tere', assetClass: 'Reksadana', priceCurrency: 'IDR', invested: 500_000, currentValue: 600_000 }),
    ]
    const bas = ownerHousehold('Bas', accounts, holdings, goals, txns, fx, cryptoUsd, 0, 2026, 6)
    // Bas cash: opening 0 + income 10,000,000 - 4,000,000 - 1,000,000 = 5,000,000; + gold 1,200,000 = 6,200,000
    expect(bas.netWorthIdr).toBe(6_200_000)
  })

  it('computes earned/spent using the same matchesOwner attribution as Dashboard/ownerComparison', () => {
    const bas = ownerHousehold('Bas', accounts, [], goals, txns, fx, cryptoUsd, 0, 2026, 6)
    expect(bas.earnedIdr).toBe(10_000_000)
    expect(bas.spentIdr).toBe(5_000_000) // 4,000,000 own + 1,000,000 shared (Bas paid it)
    expect(bas.sharedSpentIdr).toBe(1_000_000)
  })

  it("attributes a shared expense to BOTH owners' spent, even the one who didn't pay it — matching Dashboard/ownerComparison, not payer attribution", () => {
    const tere = ownerHousehold('Tere', accounts, [], goals, txns, fx, cryptoUsd, 0, 2026, 6)
    // 500,000 her own transport + 1,000,000 shared dining that Bas actually paid
    expect(tere.spentIdr).toBe(1_500_000)
    expect(tere.sharedSpentIdr).toBe(1_000_000)
  })

  it('computes savings rate as (earned - spent) / earned', () => {
    const bas = ownerHousehold('Bas', accounts, [], goals, txns, fx, cryptoUsd, 0, 2026, 6)
    expect(bas.savingsRatePercent).toBeCloseTo(50, 6) // (10m - 5m) / 10m
  })

  it('guards divide-by-zero: savings rate is 0 when earned is 0', () => {
    const tere = ownerHousehold('Tere', accounts, [], goals, txns, fx, cryptoUsd, 0, 2026, 6)
    expect(tere.earnedIdr).toBe(0)
    expect(tere.savingsRatePercent).toBe(0)
  })

  it('returns top spending categories sorted by amount, capped at 3', () => {
    const manyCatTxns: Transaction[] = [
      txn({ id: 'c1', owner: 'Bas', accountId: 'bas-bank', category: 'Groceries', amount: -1_000_000 }),
      txn({ id: 'c2', owner: 'Bas', accountId: 'bas-bank', category: 'Dining', amount: -800_000 }),
      txn({ id: 'c3', owner: 'Bas', accountId: 'bas-bank', category: 'Transport', amount: -600_000 }),
      txn({ id: 'c4', owner: 'Bas', accountId: 'bas-bank', category: 'Health', amount: -400_000 }),
    ]
    const bas = ownerHousehold('Bas', accounts, [], goals, manyCatTxns, fx, cryptoUsd, 0, 2026, 6)
    expect(bas.topCategories).toHaveLength(3)
    expect(bas.topCategories.map((c) => c.name)).toEqual(['Groceries', 'Dining', 'Transport'])
  })

  it('sums goalSaved over goals owned by this owner (weight applies within portfolio-backed goals)', () => {
    const g: Goal[] = [
      goal({ id: 'manual-goal', owner: 'Bas', backing: 'manual', saved: 2_000_000 }),
      goal({ id: 'tere-goal', owner: 'Tere', backing: 'manual', saved: 9_000_000 }),
    ]
    const bas = ownerHousehold('Bas', accounts, [], g, txns, fx, cryptoUsd, 0, 2026, 6)
    expect(bas.goalWeightFundedIdr).toBe(2_000_000)
  })

  it('narrows earned/spent/topCategories to shared-only transactions when sharedOnly is set (same total for both owners, since a shared expense belongs to both)', () => {
    const bas = ownerHousehold('Bas', accounts, [], goals, txns, fx, cryptoUsd, 0, 2026, 6, { sharedOnly: true })
    expect(bas.earnedIdr).toBe(0) // the income txn isn't shared
    expect(bas.spentIdr).toBe(1_000_000) // only the shared expense
    expect(bas.sharedSpentIdr).toBe(1_000_000)
    expect(bas.topCategories.map((c) => c.name)).toEqual(['Dining'])

    const tere = ownerHousehold('Tere', accounts, [], goals, txns, fx, cryptoUsd, 0, 2026, 6, { sharedOnly: true })
    expect(tere.spentIdr).toBe(1_000_000)
    expect(tere.sharedSpentIdr).toBe(1_000_000)
  })
})

describe('sharedSummary', () => {
  const txns: Transaction[] = [
    txn({ id: 'shared-1', owner: 'Bas', amount: -600_000, date: '2026-07-05', shared: true }),
    txn({ id: 'shared-2', owner: 'Tere', amount: -400_000, date: '2026-07-06', shared: true }),
    txn({ id: 'not-shared', owner: 'Bas', amount: -100_000, date: '2026-07-07' }),
    txn({ id: 'out-of-month', owner: 'Bas', amount: -900_000, date: '2026-06-01', shared: true }),
  ]

  it('totals shared expenses for the month and counts them, ignoring non-shared and other months', () => {
    const s = sharedSummary(txns, fx, 2026, 6)
    expect(s.totalIdr).toBe(1_000_000)
    expect(s.count).toBe(2)
  })

  it('splits paid amounts and percentages by payer owner', () => {
    const s = sharedSummary(txns, fx, 2026, 6)
    expect(s.paidByOwner.Bas).toBe(600_000)
    expect(s.paidByOwner.Tere).toBe(400_000)
    expect(s.paidSharePercent.Bas).toBeCloseTo(60, 6)
    expect(s.paidSharePercent.Tere).toBeCloseTo(40, 6)
  })

  it('computes settle-up as half the difference, naming the debtor', () => {
    const s = sharedSummary(txns, fx, 2026, 6)
    // Bas paid 600k, Tere paid 400k -> diff 200k -> Tere owes Bas 100k
    expect(s.settleUp.debtor).toBe('Tere')
    expect(s.settleUp.creditor).toBe('Bas')
    expect(s.settleUp.amountIdr).toBe(100_000)
  })

  it('settle-up is zero (no debtor/creditor) when both owners paid equally', () => {
    const equalTxns: Transaction[] = [
      txn({ id: 'a', owner: 'Bas', amount: -500_000, date: '2026-07-05', shared: true }),
      txn({ id: 'b', owner: 'Tere', amount: -500_000, date: '2026-07-06', shared: true }),
    ]
    const s = sharedSummary(equalTxns, fx, 2026, 6)
    expect(s.settleUp.amountIdr).toBe(0)
    expect(s.settleUp.debtor).toBeNull()
    expect(s.settleUp.creditor).toBeNull()
  })

  it('guards divide-by-zero: percentages are 0 when there are no shared transactions', () => {
    const s = sharedSummary([], fx, 2026, 6)
    expect(s.totalIdr).toBe(0)
    expect(s.paidSharePercent.Bas).toBe(0)
    expect(s.paidSharePercent.Tere).toBe(0)
    expect(s.settleUp.amountIdr).toBe(0)
  })
})

describe('sharedSummary settlement netting (settle-up must not be payable twice)', () => {
  // Bas paid 600k, Tere paid 400k of shared expenses -> diff 200k -> Tere owes Bas 100k.
  const baseTxns: Transaction[] = [
    txn({ id: 'shared-1', owner: 'Bas', amount: -600_000, date: '2026-07-05', shared: true }),
    txn({ id: 'shared-2', owner: 'Tere', amount: -400_000, date: '2026-07-06', shared: true }),
  ]

  function settlementTxn(overrides: Partial<Transaction>): Transaction {
    return txn({
      id: 'settle',
      type: 'transfer',
      owner: 'Tere',
      amount: 100_000,
      date: '2026-07-20',
      shared: undefined,
      settlement: true,
      settlementPeriod: '2026-07',
      ...overrides,
    })
  }

  it('settling in full reduces the outstanding amount to zero and marks isSettled', () => {
    const s = sharedSummary([...baseTxns, settlementTxn({})], fx, 2026, 6)
    expect(s.settleUp.amountIdr).toBe(0)
    expect(s.settleUp.debtor).toBeNull()
    expect(s.settleUp.creditor).toBeNull()
    expect(s.settledIdr).toBe(100_000)
    expect(s.isSettled).toBe(true)
  })

  it('a partial settlement leaves the remainder outstanding and does not mark isSettled', () => {
    const s = sharedSummary([...baseTxns, settlementTxn({ amount: 60_000 })], fx, 2026, 6)
    expect(s.settleUp.amountIdr).toBe(40_000)
    expect(s.settleUp.debtor).toBe('Tere')
    expect(s.settleUp.creditor).toBe('Bas')
    expect(s.settledIdr).toBe(60_000)
    expect(s.isSettled).toBe(false)
  })

  it('a settlement recorded in a different month does not affect this month', () => {
    const s = sharedSummary([...baseTxns, settlementTxn({ settlementPeriod: '2026-06', date: '2026-06-20' })], fx, 2026, 6)
    expect(s.settleUp.amountIdr).toBe(100_000)
    expect(s.settleUp.debtor).toBe('Tere')
    expect(s.settledIdr).toBe(0)
    expect(s.isSettled).toBe(false)
  })

  it('a second settlement after the debt is already paid off cannot create new outstanding debt or duplicate the transfer effect', () => {
    const s = sharedSummary(
      [...baseTxns, settlementTxn({ id: 'settle-1' }), settlementTxn({ id: 'settle-2' })],
      fx,
      2026,
      6
    )
    expect(s.settleUp.amountIdr).toBe(0)
    expect(s.settleUp.debtor).toBeNull()
    expect(s.settledIdr).toBe(200_000) // both transfers counted, but outstanding floors at 0
    expect(s.isSettled).toBe(true)
  })

  it('does not mark isSettled when there was never any debt (paid equally, nothing recorded)', () => {
    const equalTxns: Transaction[] = [
      txn({ id: 'a', owner: 'Bas', amount: -500_000, date: '2026-07-05', shared: true }),
      txn({ id: 'b', owner: 'Tere', amount: -500_000, date: '2026-07-06', shared: true }),
    ]
    const s = sharedSummary(equalTxns, fx, 2026, 6)
    expect(s.settleUp.amountIdr).toBe(0)
    expect(s.isSettled).toBe(false)
  })
})

describe('settlementPeriodKey', () => {
  it('formats a zero-based month index as a 1-based, zero-padded YYYY-MM key', () => {
    expect(settlementPeriodKey(2026, 6)).toBe('2026-07')
    expect(settlementPeriodKey(2026, 0)).toBe('2026-01')
    expect(settlementPeriodKey(2026, 11)).toBe('2026-12')
  })
})

describe('netWorthContributionSplit', () => {
  it('computes each owner\'s percentage of the combined (non-negative) net worth', () => {
    const split = netWorthContributionSplit(150_000_000, 50_000_000)
    expect(split.bas).toBeCloseTo(75, 6)
    expect(split.tere).toBeCloseTo(25, 6)
  })

  it('guards divide-by-zero when combined net worth is 0 or negative', () => {
    expect(netWorthContributionSplit(0, 0)).toEqual({ bas: 0, tere: 0 })
    expect(netWorthContributionSplit(-1_000_000, -2_000_000)).toEqual({ bas: 0, tere: 0 })
  })
})

describe('goalsByOwner', () => {
  it('returns each goal with an owner chip and progress percent', () => {
    const goals: Goal[] = [
      goal({ id: 'g1', name: 'Trip', owner: 'Bas', backing: 'manual', saved: 5_000_000, target: 10_000_000 }),
      goal({ id: 'g2', name: 'Umrah', owner: 'Tere', backing: 'manual', saved: 3_000_000, target: 12_000_000 }),
    ]
    const result = goalsByOwner(goals, [], [], 0, fx)
    expect(result.find((g) => g.id === 'g1')).toMatchObject({ ownerChip: 'B', progressPercent: 50 })
    expect(result.find((g) => g.id === 'g2')).toMatchObject({ ownerChip: 'T', progressPercent: 25 })
  })

  it('guards divide-by-zero: progress is 0 when target is 0', () => {
    const goals: Goal[] = [goal({ id: 'g1', owner: 'Bas', backing: 'manual', saved: 1_000_000, target: 0 })]
    const result = goalsByOwner(goals, [], [], 0, fx)
    expect(result[0].progressPercent).toBe(0)
  })
})

describe('settleAccounts', () => {
  const accounts: Account[] = [
    account({ id: 'bas-card', owner: 'Bas', type: 'credit_card' }),
    account({ id: 'bas-bank', owner: 'Bas', type: 'bank' }),
    account({ id: 'tere-bank', owner: 'Tere', type: 'bank' }),
  ]

  it("prefers a liquid account over a credit card for the debtor's source account", () => {
    const result = settleAccounts('Bas', 'Tere', accounts)
    expect(result.from?.id).toBe('bas-bank')
    expect(result.to?.id).toBe('tere-bank')
  })

  it('returns undefined for a side with no accounts at all', () => {
    const result = settleAccounts('Tere', 'Bas', accounts.filter((a) => a.owner !== 'Tere'))
    expect(result.from).toBeUndefined()
    expect(result.to?.id).toBe('bas-bank')
  })

  // Regression: the settle amount is always an IDR figure and buildSettleTransaction always
  // writes currency: 'IDR', but accountBalance ignores Transaction.currency for transfers and
  // subtracts the raw amount from a balance denominated in account.currency. Picking a non-IDR
  // account here would silently corrupt that account's balance by the FX rate.
  it('returns undefined when the owner has no IDR account (only a USD account)', () => {
    const usdOnly: Account[] = [account({ id: 'bas-usd', owner: 'Bas', type: 'bank', currency: 'USD' })]
    const result = settleAccounts('Bas', 'Tere', [...usdOnly, ...accounts.filter((a) => a.owner === 'Tere')])
    expect(result.from).toBeUndefined()
  })

  it('picks the IDR account when the owner has both a USD and an IDR account', () => {
    const mixed: Account[] = [
      account({ id: 'bas-usd', owner: 'Bas', type: 'bank', currency: 'USD' }),
      account({ id: 'bas-idr', owner: 'Bas', type: 'bank', currency: 'IDR' }),
    ]
    const result = settleAccounts('Bas', 'Tere', [...mixed, ...accounts.filter((a) => a.owner === 'Tere')])
    expect(result.from?.id).toBe('bas-idr')
  })

  it('still prefers a liquid IDR account over an IDR credit card (type-priority ordering holds among IDR accounts)', () => {
    const mixed: Account[] = [
      account({ id: 'bas-usd-bank', owner: 'Bas', type: 'bank', currency: 'USD' }),
      account({ id: 'bas-idr-card', owner: 'Bas', type: 'credit_card', currency: 'IDR' }),
      account({ id: 'bas-idr-pocket', owner: 'Bas', type: 'pocket', currency: 'IDR' }),
    ]
    const result = settleAccounts('Bas', 'Tere', [...mixed, ...accounts.filter((a) => a.owner === 'Tere')])
    expect(result.from?.id).toBe('bas-idr-pocket')
  })
})

describe('buildSettleTransaction', () => {
  it('builds a transfer transaction debiting the debtor and crediting the creditor', () => {
    const from = account({ id: 'tere-bank', owner: 'Tere', name: 'Tere Bank' })
    const to = account({ id: 'bas-bank', owner: 'Bas', name: 'Bas Bank' })
    const t = buildSettleTransaction('Tere', 'Bas', 242_000, from, to, 'txn-1', '2026-07-26', '2026-07')

    expect(t.type).toBe('transfer')
    expect(t.owner).toBe('Tere')
    expect(t.accountId).toBe('tere-bank')
    expect(t.toAccountId).toBe('bas-bank')
    expect(t.amount).toBe(242_000)
    expect(t.currency).toBe('IDR')
    expect(t.id).toBe('txn-1')
    expect(t.date).toBe('2026-07-26')
    expect(t.settlement).toBe(true)
    expect(t.settlementPeriod).toBe('2026-07')
  })
})
