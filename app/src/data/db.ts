import PouchDB from 'pouchdb-browser'
import {
  accounts as seedAccounts,
  transactions as seedTransactions,
  budgetCategories as seedBudgets,
  goals as seedGoals,
  holdings as seedHoldings,
  subscriptions as seedSubs,
  incomeEntries as seedIncome,
  type Account,
  type Transaction,
  type BudgetCategory,
  type Goal,
  type Holding,
  type Subscription,
  type IncomeEntry,
} from './mockData'
import type { Snapshot } from './snapshots'
import type { PriceOverride } from './prices'
import { computeLedgerMigration, computeGoalsMigration, computeSubscriptionsMigration, computeCategoryMigration } from './migrate'

/**
 * Local-first data layer.
 *
 * Every read/write hits a local PouchDB (IndexedDB) so the app works fully
 * offline. When a hub URL is configured (the household PC), we run live
 * bidirectional replication to it. See PRD v3.0 §3.
 *
 * Documents are keyed `${docType}:${id}` and carry a `docType` field.
 */

export const db = new PouchDB('duit')

const HUB_KEY = 'duit-hub-url'

export function getHubUrl(): string {
  return localStorage.getItem(HUB_KEY) ?? ''
}
export function setHubUrl(url: string) {
  localStorage.setItem(HUB_KEY, url.trim().replace(/\/+$/, ''))
}

export type DocType = 'account' | 'transaction' | 'budget' | 'goal' | 'holding' | 'subscription' | 'income' | 'snapshot' | 'priceOverride'

export type BaseDoc = { _id: string; _rev?: string; docType: DocType; id: string }
export type Stored<T> = T & BaseDoc

export function newId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

// ---- generic CRUD ---------------------------------------------------------

export async function listByType<T extends { id: string }>(docType: DocType): Promise<Stored<T>[]> {
  const res = await db.allDocs<Stored<T>>({
    include_docs: true,
    startkey: `${docType}:`,
    endkey: `${docType}:￰`,
  })
  return res.rows.map((r) => r.doc!).filter(Boolean)
}

export async function putEntity<T extends { id: string }>(docType: DocType, entity: T): Promise<void> {
  const _id = `${docType}:${entity.id}`
  let _rev: string | undefined
  try {
    _rev = (await db.get(_id))._rev
  } catch {
    /* new doc */
  }
  await db.put({ ...entity, _id, docType, ...(_rev ? { _rev } : {}) })
}

export async function removeEntity(docType: DocType, id: string): Promise<void> {
  const doc = await db.get(`${docType}:${id}`)
  await db.remove(doc)
}

// ---- seeding --------------------------------------------------------------

async function seedCollection<T extends { id: string }>(docType: DocType, rows: T[]): Promise<void> {
  const existing = await listByType<T>(docType)
  if (existing.length > 0) return
  await db.bulkDocs(rows.map((r) => ({ ...r, _id: `${docType}:${r.id}`, docType })))
}

/** Idempotently seed each collection from the mock data if it's empty. */
export async function seedIfEmpty(): Promise<void> {
  await seedCollection('account', seedAccounts)
  await seedCollection('transaction', seedTransactions)
  await seedCollection('budget', seedBudgets)
  await seedCollection('goal', seedGoals)
  await seedCollection('holding', seedHoldings)
  await seedCollection('subscription', seedSubs)
  await seedCollection('income', seedIncome)
}

/** True when `err` is a PouchDB write conflict (another writer already applied this doc). */
function isConflict(err: unknown): boolean {
  const e = err as { status?: number; name?: string } | undefined
  return e?.status === 409 || e?.name === 'conflict'
}

/**
 * Backfills `Account.openingBalance` and `Transaction.accountId`/`toAccountId` on data that was
 * seeded/entered before those fields existed (see docs/superpowers/specs/2026-07-23-ledger-foundation-design.md).
 * Safe to call on every load: `computeLedgerMigration` only returns patches for docs that still
 * need them, so an already-migrated store produces zero writes.
 */
async function doMigrateLedger(): Promise<void> {
  const accounts = await listAccounts()
  const txns = await listTransactions()
  const patches = computeLedgerMigration(accounts, txns)

  const txnById = new Map(txns.map((t) => [t.id, t]))
  for (const p of patches.txns) {
    const t = txnById.get(p.id)
    if (!t) continue
    try {
      await putEntity('transaction', {
        ...t,
        accountId: p.accountId,
        ...(p.toAccountId ? { toAccountId: p.toAccountId } : {}),
      })
    } catch (err) {
      if (!isConflict(err)) throw err
      console.warn(`migrateLedger: conflict writing transaction ${p.id}, already migrated by another pass`)
    }
  }

  const accountById = new Map(accounts.map((a) => [a.id, a]))
  for (const p of patches.accounts) {
    const a = accountById.get(p.id)
    if (!a) continue
    try {
      await putEntity('account', { ...a, openingBalance: p.openingBalance })
    } catch (err) {
      if (!isConflict(err)) throw err
      console.warn(`migrateLedger: conflict writing account ${p.id}, already migrated by another pass`)
    }
  }
}

/**
 * Backfills `Goal.backing` (defaulting to `'manual'`) on goals seeded/entered before that field
 * existed. Safe to call on every load: `computeGoalsMigration` only returns patches for goals
 * still missing `backing`, so an already-migrated store produces zero writes.
 */
async function doMigrateGoals(): Promise<void> {
  const goals = await listGoals()
  const patches = computeGoalsMigration(goals)

  const goalById = new Map(goals.map((g) => [g.id, g]))
  for (const p of patches.goals) {
    const g = goalById.get(p.id)
    if (!g) continue
    try {
      await putEntity('goal', { ...g, backing: p.backing })
    } catch (err) {
      if (!isConflict(err)) throw err
      console.warn(`migrateGoals: conflict writing goal ${p.id}, already migrated by another pass`)
    }
  }
}

/**
 * Backfills `Subscription.cadence` (defaulting to `'monthly'`) on subscriptions seeded/entered
 * before that field existed. Safe to call on every load: `computeSubscriptionsMigration` only
 * returns patches for subscriptions still missing `cadence`, so an already-migrated store
 * produces zero writes.
 */
async function doMigrateSubscriptions(): Promise<void> {
  const subs = await listSubscriptions()
  const patches = computeSubscriptionsMigration(subs)

  const subById = new Map(subs.map((s) => [s.id, s]))
  for (const p of patches.subs) {
    const s = subById.get(p.id)
    if (!s) continue
    try {
      await putEntity('subscription', { ...s, cadence: p.cadence })
    } catch (err) {
      if (!isConflict(err)) throw err
      console.warn(`migrateSubscriptions: conflict writing subscription ${p.id}, already migrated by another pass`)
    }
  }
}

/**
 * Backfills `Transaction.category`/`categoryColor` on transactions saved with a legacy/drifted
 * category name (e.g. singular "Subscription") to their canonical `CATEGORIES` equivalent. Safe
 * to call on every load: `computeCategoryMigration` only returns patches for docs still on a
 * non-canonical name, so an already-migrated store produces zero writes.
 */
async function doMigrateCategories(): Promise<void> {
  const txns = await listTransactions()
  const patches = computeCategoryMigration(txns)

  const txnById = new Map(txns.map((t) => [t.id, t]))
  for (const p of patches.txns) {
    const t = txnById.get(p.id)
    if (!t) continue
    try {
      await putEntity('transaction', { ...t, category: p.category, categoryColor: p.categoryColor })
    } catch (err) {
      if (!isConflict(err)) throw err
      console.warn(`migrateCategories: conflict writing transaction ${p.id}, already migrated by another pass`)
    }
  }
}

// Module-level in-flight promises so concurrent callers (e.g. React StrictMode's double-invoked
// startup effect) share a single migration pass instead of racing two read-then-write cycles
// against the same docs (which produces PouchDB 409 conflicts on the second writer).
let ledgerMigration: Promise<void> | null = null
export function migrateLedger(): Promise<void> {
  return (ledgerMigration ??= doMigrateLedger())
}

let goalsMigration: Promise<void> | null = null
export function migrateGoals(): Promise<void> {
  return (goalsMigration ??= doMigrateGoals())
}

let subscriptionsMigration: Promise<void> | null = null
export function migrateSubscriptions(): Promise<void> {
  return (subscriptionsMigration ??= doMigrateSubscriptions())
}

let categoriesMigration: Promise<void> | null = null
export function migrateCategories(): Promise<void> {
  return (categoriesMigration ??= doMigrateCategories())
}

// ---- typed helpers --------------------------------------------------------

export const listAccounts = () => listByType<Account>('account')
export const putAccount = (a: Account) => putEntity('account', a)
export const deleteAccount = (id: string) => removeEntity('account', id)

export const listTransactions = () => listByType<Transaction>('transaction')
export const putTransaction = (t: Transaction) => putEntity('transaction', t)

export const listBudgets = () => listByType<BudgetCategory>('budget')
export const putBudget = (b: BudgetCategory) => putEntity('budget', b)

export const listGoals = () => listByType<Goal>('goal')
export const putGoal = (g: Goal) => putEntity('goal', g)

export const listHoldings = () => listByType<Holding>('holding')
export const putHolding = (h: Holding) => putEntity('holding', h)
export const deleteHolding = (id: string) => removeEntity('holding', id)

export const listSubscriptions = () => listByType<Subscription>('subscription')
export const putSubscription = (s: Subscription) => putEntity('subscription', s)

export const listIncome = () => listByType<IncomeEntry>('income')
export const putIncome = (i: IncomeEntry) => putEntity('income', i)

export const listSnapshots = () => listByType<Snapshot>('snapshot')
export const putSnapshot = (s: Snapshot) => putEntity('snapshot', s)

// priceOverride starts empty — there's no mock/seed data, only user-entered overrides.
export const listPriceOverrides = () => listByType<PriceOverride>('priceOverride')
export const putPriceOverride = (o: PriceOverride) => putEntity('priceOverride', o)
export const deletePriceOverride = (id: string) => removeEntity('priceOverride', id)

// ---- sync -----------------------------------------------------------------

export type SyncState = 'offline' | 'connecting' | 'synced' | 'syncing' | 'error'

let handler: PouchDB.Replication.Sync<object> | null = null

export function startSync(onState: (s: SyncState) => void, onChange?: () => void): () => void {
  const url = getHubUrl()
  if (!url) {
    onState('offline')
    return () => {}
  }
  stopSync()
  onState('connecting')
  const remote = new PouchDB(`${url}/duit`)
  handler = db.sync(remote, { live: true, retry: true }) as unknown as PouchDB.Replication.Sync<object>

  handler
    .on('active', () => onState('syncing'))
    .on('paused', (err?: unknown) => onState(err ? 'error' : 'synced'))
    .on('change', () => {
      onState('syncing')
      onChange?.()
    })
    .on('denied', () => onState('error'))
    .on('error', () => onState('error'))

  return stopSync
}

export function stopSync() {
  if (handler) {
    handler.cancel()
    handler = null
  }
}

export async function pingHub(): Promise<boolean> {
  const url = getHubUrl()
  if (!url) return false
  try {
    const base = url.replace(/\/db$/, '')
    const res = await fetch(`${base}/hub/health`, { method: 'GET' })
    return res.ok
  } catch {
    return false
  }
}
