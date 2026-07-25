import type { Account, Transaction, Goal, Subscription } from './mockData'
import { txnDelta } from './aggregates'
import { canonicalCategory, categoryByName } from './categories'

/**
 * One-time migration helpers that backfill data seeded/entered before `Account.openingBalance`
 * and `Transaction.accountId`/`toAccountId` existed. Pure and idempotent: safe to compute on
 * every load — an already-migrated doc simply produces no patch.
 */

/** Case-sensitive exact match of an account by display name. */
export function resolveAccountId(name: string, accounts: Account[]): string | undefined {
  return accounts.find((a) => a.name === name)?.id
}

/** Transfer merchants are formatted "To {accountName}" — resolve the destination account id. */
export function parseTransferDestId(merchant: string, accounts: Account[]): string | undefined {
  if (!merchant.startsWith('To ')) return undefined
  return resolveAccountId(merchant.slice('To '.length), accounts)
}

/**
 * Inverse of `accountBalance`: given the legacy stored balance for an account, back-calculate the
 * opening balance such that `accountBalance({ ...account, openingBalance: result }, txns)` equals
 * `storedBalance`.
 */
export function backCalcOpeningBalance(storedBalance: number, accountId: string, txns: Transaction[]): number {
  let delta = 0
  for (const t of txns) {
    delta += txnDelta(t, accountId)
  }
  return storedBalance - delta
}

export interface LedgerMigrationPatches {
  txns: { id: string; accountId: string; toAccountId?: string }[]
  accounts: { id: string; openingBalance: number }[]
}

/**
 * Pure planner: figures out which transaction/account docs are missing the new ledger fields and
 * what values they should get. Callers persist the returned patches; nothing here touches storage.
 */
export function computeLedgerMigration(accounts: Account[], txns: Transaction[]): LedgerMigrationPatches {
  const txnPatches: { id: string; accountId: string; toAccountId?: string }[] = []

  for (const t of txns) {
    if (t.accountId) continue // already migrated
    const accountId = resolveAccountId(t.account, accounts)
    if (!accountId) continue // can't resolve — skip, leave as-is

    const patch: { id: string; accountId: string; toAccountId?: string } = { id: t.id, accountId }
    if (t.type === 'transfer') {
      const toAccountId = parseTransferDestId(t.merchant, accounts)
      if (toAccountId) patch.toAccountId = toAccountId
    }
    txnPatches.push(patch)
  }

  // Reflect the resolved accountIds so opening-balance back-calc sees the correct deltas.
  const patchById = new Map(txnPatches.map((p) => [p.id, p]))
  const resolvedTxns: Transaction[] = txns.map((t) => {
    const p = patchById.get(t.id)
    if (!p) return t
    return { ...t, accountId: p.accountId, ...(p.toAccountId ? { toAccountId: p.toAccountId } : {}) }
  })

  const accountPatches: { id: string; openingBalance: number }[] = []
  for (const a of accounts) {
    if (a.openingBalance !== undefined) continue // already migrated
    accountPatches.push({ id: a.id, openingBalance: backCalcOpeningBalance(a.balance, a.id, resolvedTxns) })
  }

  return { txns: txnPatches, accounts: accountPatches }
}

export interface GoalsMigrationPatches {
  goals: { id: string; backing: 'manual' }[]
}

/**
 * Pure planner: goals seeded/entered before `Goal.backing` existed default to `'manual'`, keeping
 * their current `saved` value untouched (no visible change until the user re-assigns a backing).
 * Idempotent — a goal that already has a `backing` produces no patch.
 */
export function computeGoalsMigration(goals: Goal[]): GoalsMigrationPatches {
  const patches: { id: string; backing: 'manual' }[] = []
  for (const g of goals) {
    if (g.backing) continue // already migrated
    patches.push({ id: g.id, backing: 'manual' })
  }
  return { goals: patches }
}

export interface CategoryMigrationPatches {
  txns: { id: string; category: string; categoryColor: string }[]
}

/**
 * Pure planner: transactions whose stored `category` is a legacy/drifted name (e.g. singular
 * "Subscription") get rewritten to the canonical `CATEGORIES` name and color, so a store that has
 * been running since before the categories were unified converges to one consistent set of names.
 * Idempotent — a transaction already on its canonical name produces no patch.
 */
export function computeCategoryMigration(txns: Transaction[]): CategoryMigrationPatches {
  const patches: { id: string; category: string; categoryColor: string }[] = []
  for (const t of txns) {
    const canonical = canonicalCategory(t.category)
    if (canonical === t.category) continue // already canonical
    const preset = categoryByName(canonical)
    patches.push({ id: t.id, category: canonical, categoryColor: preset?.color ?? t.categoryColor })
  }
  return { txns: patches }
}

export interface SubscriptionsMigrationPatches {
  subs: { id: string; cadence: 'monthly' }[]
}

/**
 * Pure planner: subscriptions seeded/entered before `Subscription.cadence` existed default to
 * `'monthly'` (they were all monthly before E4). Idempotent — a subscription that already has a
 * `cadence` produces no patch.
 */
export function computeSubscriptionsMigration(subs: Subscription[]): SubscriptionsMigrationPatches {
  const patches: { id: string; cadence: 'monthly' }[] = []
  for (const s of subs) {
    if (s.cadence) continue // already migrated
    patches.push({ id: s.id, cadence: 'monthly' })
  }
  return { subs: patches }
}
