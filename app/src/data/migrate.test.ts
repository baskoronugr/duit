import { describe, it, expect } from 'vitest'
import {
  resolveAccountId,
  parseTransferDestId,
  backCalcOpeningBalance,
  computeLedgerMigration,
  computeGoalsMigration,
  computeSubscriptionsMigration,
  computeCategoryMigration,
} from './migrate'
import { accountBalance } from './aggregates'
import type { Account, Transaction, Goal, Subscription } from './mockData'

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

const utama = account({ id: 'bca-utama', name: 'BCA Utama', balance: 1_000_000, openingBalance: 1_000_000 })
const emergency = account({
  id: 'bca-emergency',
  name: 'Emergency pocket',
  balance: 500_000,
  openingBalance: 500_000,
})

describe('resolveAccountId', () => {
  it('resolves by exact name match', () => {
    expect(resolveAccountId('BCA Utama', [utama, emergency])).toBe('bca-utama')
  })

  it('returns undefined when no account matches', () => {
    expect(resolveAccountId('Nonexistent Bank', [utama, emergency])).toBeUndefined()
  })
})

describe('parseTransferDestId', () => {
  it('strips "To " and resolves the destination account', () => {
    expect(parseTransferDestId('To Emergency pocket', [utama, emergency])).toBe('bca-emergency')
  })

  it('returns undefined for a non-transfer merchant string', () => {
    expect(parseTransferDestId('Superindo', [utama, emergency])).toBeUndefined()
  })
})

describe('backCalcOpeningBalance', () => {
  it('is the inverse of accountBalance: derived balance equals the stored balance', () => {
    const storedBalance = 1_300_000
    const txns: Transaction[] = [
      txn({ accountId: 'a', type: 'expense', amount: -200_000 }),
      txn({ accountId: 'a', type: 'income', amount: 500_000 }),
    ]
    const opening = backCalcOpeningBalance(storedBalance, 'a', txns)
    // storedBalance(1,300,000) - (500,000 - 200,000) = 1,000,000
    expect(opening).toBe(1_000_000)
    const acct = account({ id: 'a', openingBalance: opening })
    expect(accountBalance(acct, txns)).toBe(storedBalance)
  })

  it('handles an account with no matching transactions', () => {
    const opening = backCalcOpeningBalance(750_000, 'a', [txn({ accountId: 'other', amount: -1 })])
    expect(opening).toBe(750_000)
  })
})

describe('computeLedgerMigration', () => {
  // Legacy fixtures: pre-L1 data has no accountId on transactions and no openingBalance on
  // accounts. Cast through unknown since the current types require both fields.
  const legacyUtama = {
    id: 'bca-utama',
    name: 'BCA Utama',
    institution: 'BCA',
    masked: '',
    type: 'bank',
    currency: 'IDR',
    balance: 1_000_000,
    openingBalance: undefined,
    owner: 'Bas',
    color: '#000000',
  } as unknown as Account

  const legacyEmergency = {
    id: 'bca-emergency',
    name: 'Emergency pocket',
    institution: 'BCA',
    masked: '',
    type: 'pocket',
    currency: 'IDR',
    balance: 500_000,
    openingBalance: undefined,
    owner: 'Bas',
    color: '#000000',
  } as unknown as Account

  const legacyExpense = {
    id: 't1',
    merchant: 'Superindo',
    category: 'Groceries',
    categoryColor: '#000000',
    account: 'BCA Utama',
    accountId: '',
    amount: -100_000,
    currency: 'IDR',
    date: '2026-07-10',
    owner: 'Bas',
    source: 'manual',
    type: 'expense',
  } as unknown as Transaction

  const legacyTransfer = {
    id: 't2',
    merchant: 'To Emergency pocket',
    category: 'Transfer',
    categoryColor: '#000000',
    account: 'BCA Utama',
    accountId: '',
    amount: 200_000,
    currency: 'IDR',
    date: '2026-07-11',
    owner: 'Bas',
    source: 'manual',
    type: 'transfer',
  } as unknown as Transaction

  const legacyAccounts = [legacyUtama, legacyEmergency]
  const legacyTxns = [legacyExpense, legacyTransfer]

  it('backfills accountId, resolves transfer toAccountId, and back-calcs opening balances', () => {
    const patches = computeLedgerMigration(legacyAccounts, legacyTxns)

    expect(patches.txns).toEqual([
      { id: 't1', accountId: 'bca-utama' },
      { id: 't2', accountId: 'bca-utama', toAccountId: 'bca-emergency' },
    ])

    // bca-utama: stored 1,000,000. txnDeltas once patched: expense -100,000 (t1), transfer -200,000 (t2 source).
    // opening = 1,000,000 - (-100,000 - 200,000) = 1,300,000
    // bca-emergency: stored 500,000. txnDelta: transfer +200,000 (t2 dest).
    // opening = 500,000 - 200,000 = 300,000
    expect(patches.accounts).toEqual(
      expect.arrayContaining([
        { id: 'bca-utama', openingBalance: 1_300_000 },
        { id: 'bca-emergency', openingBalance: 300_000 },
      ])
    )
    expect(patches.accounts).toHaveLength(2)

    // Verify the back-calculated opening balances actually reproduce the stored balances once the
    // txns carry the resolved accountId/toAccountId.
    const patchedTxns: Transaction[] = legacyTxns.map((t) => {
      const p = patches.txns.find((x) => x.id === t.id)!
      return { ...t, accountId: p.accountId, ...(p.toAccountId ? { toAccountId: p.toAccountId } : {}) }
    })
    const patchedUtama = { ...legacyUtama, openingBalance: patches.accounts.find((a) => a.id === 'bca-utama')!.openingBalance }
    const patchedEmergency = {
      ...legacyEmergency,
      openingBalance: patches.accounts.find((a) => a.id === 'bca-emergency')!.openingBalance,
    }
    expect(accountBalance(patchedUtama, patchedTxns)).toBe(1_000_000)
    expect(accountBalance(patchedEmergency, patchedTxns)).toBe(500_000)
  })

  it('is idempotent: running again on already-migrated data yields empty patches', () => {
    const firstPass = computeLedgerMigration(legacyAccounts, legacyTxns)

    const migratedAccounts: Account[] = legacyAccounts.map((a) => ({
      ...a,
      openingBalance: firstPass.accounts.find((p) => p.id === a.id)!.openingBalance,
    }))
    const migratedTxns: Transaction[] = legacyTxns.map((t) => {
      const p = firstPass.txns.find((x) => x.id === t.id)!
      return { ...t, accountId: p.accountId, ...(p.toAccountId ? { toAccountId: p.toAccountId } : {}) }
    })

    const secondPass = computeLedgerMigration(migratedAccounts, migratedTxns)
    expect(secondPass).toEqual({ txns: [], accounts: [] })
  })

  it('skips a transaction whose account name has no match, and does not resolve toAccountId for non-transfers', () => {
    const unresolvable = {
      ...legacyExpense,
      id: 't3',
      account: 'Unknown Bank',
      accountId: '',
    } as unknown as Transaction
    const patches = computeLedgerMigration(legacyAccounts, [unresolvable])
    expect(patches.txns).toEqual([])
  })

  it('leaves already-populated fields untouched (skips already-migrated docs)', () => {
    const migratedAccount = account({ id: 'bca-utama', name: 'BCA Utama', balance: 1_000_000, openingBalance: 1_000_000 })
    const migratedTxn = txn({ id: 't1', accountId: 'bca-utama', account: 'BCA Utama' })
    const patches = computeLedgerMigration([migratedAccount], [migratedTxn])
    expect(patches).toEqual({ txns: [], accounts: [] })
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

describe('computeGoalsMigration', () => {
  it('backfills backing:"manual" on a goal missing the field, keeping its stored saved value', () => {
    const legacyGoal = { ...goal({ id: 'g1', saved: 4_200_000 }), backing: undefined } as unknown as Goal
    const patches = computeGoalsMigration([legacyGoal])
    expect(patches.goals).toEqual([{ id: 'g1', backing: 'manual' }])
  })

  it('is idempotent: a goal that already has backing produces no patch', () => {
    const migrated = goal({ id: 'g1', backing: 'pocket', pocketAccountId: 'acc' })
    const patches = computeGoalsMigration([migrated])
    expect(patches.goals).toEqual([])
  })

  it('handles a mix of migrated and unmigrated goals', () => {
    const legacyGoal = { ...goal({ id: 'g1' }), backing: undefined } as unknown as Goal
    const migratedGoal = goal({ id: 'g2', backing: 'portfolio' })
    const patches = computeGoalsMigration([legacyGoal, migratedGoal])
    expect(patches.goals).toEqual([{ id: 'g1', backing: 'manual' }])
  })
})

function subscription(overrides: Partial<Subscription>): Subscription {
  return {
    id: 'sub',
    name: 'Netflix',
    initial: 'N',
    color: '#000000',
    amount: 186_000,
    currency: 'IDR',
    renewsInDays: 3,
    owner: 'Bas',
    cadence: 'monthly',
    ...overrides,
  }
}

describe('computeCategoryMigration', () => {
  it('rewrites a legacy category name and color to their canonical CATEGORIES equivalent', () => {
    const legacyTxn = txn({ id: 't1', category: 'Subscription', categoryColor: '#FB923C' })
    const patches = computeCategoryMigration([legacyTxn])
    expect(patches.txns).toEqual([{ id: 't1', category: 'Subscriptions', categoryColor: '#FB923C' }])
  })

  it('is idempotent: a transaction already on its canonical name produces no patch', () => {
    const patches = computeCategoryMigration([txn({ id: 't1', category: 'Subscriptions', categoryColor: '#FB923C' })])
    expect(patches.txns).toEqual([])
  })

  it('leaves categories with no known canonical mapping untouched', () => {
    const patches = computeCategoryMigration([txn({ id: 't1', category: 'Income', categoryColor: '#34D399' })])
    expect(patches.txns).toEqual([])
  })

  it('handles a mix of legacy and already-canonical transactions', () => {
    const legacy = txn({ id: 't1', category: 'Subscription' })
    const canonical = txn({ id: 't2', category: 'Groceries' })
    const patches = computeCategoryMigration([legacy, canonical])
    expect(patches.txns).toEqual([{ id: 't1', category: 'Subscriptions', categoryColor: '#FB923C' }])
  })

  it('rewrites the drifted ReceiptScan/AddSubscription category names to their canonical envelope (I2)', () => {
    const home = txn({ id: 't1', category: 'Home', categoryColor: '#F6CE45' })
    const utilities = txn({ id: 't2', category: 'Utilities', categoryColor: '#FB923C' })
    const fun = txn({ id: 't3', category: 'Fun', categoryColor: '#A78BFA' })
    const patches = computeCategoryMigration([home, utilities, fun])
    expect(patches.txns).toEqual([
      { id: 't1', category: 'Household', categoryColor: '#3A3A44' },
      { id: 't2', category: 'Household', categoryColor: '#3A3A44' },
      { id: 't3', category: 'Other', categoryColor: '#8E8E99' },
    ])
  })
})

describe('computeSubscriptionsMigration', () => {
  it('backfills cadence:"monthly" on a subscription missing the field', () => {
    const legacySub = { ...subscription({ id: 's1' }), cadence: undefined } as unknown as Subscription
    const patches = computeSubscriptionsMigration([legacySub])
    expect(patches.subs).toEqual([{ id: 's1', cadence: 'monthly' }])
  })

  it('is idempotent: a subscription that already has a cadence produces no patch', () => {
    const migrated = subscription({ id: 's1', cadence: 'annual' })
    const patches = computeSubscriptionsMigration([migrated])
    expect(patches.subs).toEqual([])
  })

  it('handles a mix of migrated and unmigrated subscriptions', () => {
    const legacySub = { ...subscription({ id: 's1' }), cadence: undefined } as unknown as Subscription
    const migratedSub = subscription({ id: 's2', cadence: 'annual' })
    const patches = computeSubscriptionsMigration([legacySub, migratedSub])
    expect(patches.subs).toEqual([{ id: 's1', cadence: 'monthly' }])
  })
})
