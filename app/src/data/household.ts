/**
 * Household split (Bas vs Tere) data layer feeding the `/household` screen — see
 * `.superpowers/sdd/task-3-brief.md` (D5). Reuses `derive`/`aggregates`/`analysis` helpers
 * instead of reimplementing FX conversion, category breakdown, or goal-saved derivation.
 * All money is expressed in IDR.
 *
 * Ownership note: a "shared" transaction is still recorded with a single `owner` — the person
 * who actually paid from their account — so per-owner earned/spent below simply filters by
 * `t.owner === owner`. This differs from `analysis.ownerComparison` / `derive.matchesOwner`,
 * which count a shared expense for *both* people (used to answer "what did this person benefit
 * from"); here we're answering "who actually paid", which is what the settle-up math needs.
 *
 * Net worth share intentionally reuses the exact same ownership attribution as
 * `Dashboard`'s owner filter and `analysis.ownerComparison` (owner-filtered accounts/holdings,
 * full unfiltered txns for balance derivation) so the two screens never disagree.
 */
import type { Account, Transaction, Holding, Goal } from './mockData'
import type { FxToIdr } from './prices'
import { monthTotals, toIdr, inMonth } from './derive'
import { netWorthIdr, goalSaved } from './aggregates'
import { categoryBreakdown, type CategorySlice } from './analysis'

export type HouseholdOwner = 'Bas' | 'Tere'
export const HOUSEHOLD_OWNERS: HouseholdOwner[] = ['Bas', 'Tere']

export interface OwnerHousehold {
  owner: HouseholdOwner
  accountCount: number
  cardCount: number
  earnedIdr: number
  spentIdr: number
  netWorthIdr: number
  /** (earned - spent) / earned * 100, 0 when earned <= 0. */
  savingsRatePercent: number
  topCategories: CategorySlice[]
  goalWeightFundedIdr: number
}

export interface HouseholdOptions {
  /** Narrows earned/spent/topCategories to transactions marked `shared === true`. */
  sharedOnly?: boolean
}

/** Per-owner household stats for the given month (see module doc for the ownership rules used). */
export function ownerHousehold(
  owner: HouseholdOwner,
  accounts: Account[],
  holdings: Holding[],
  goals: Goal[],
  txns: Transaction[],
  fx: FxToIdr,
  cryptoUsd: (coinId: string) => number | undefined,
  portfolioValueIdr: number,
  year: number,
  month0: number,
  options: HouseholdOptions = {}
): OwnerHousehold {
  const ownerAccounts = accounts.filter((a) => a.owner === owner)
  const accountCount = ownerAccounts.filter((a) => a.type !== 'credit_card').length
  const cardCount = ownerAccounts.filter((a) => a.type === 'credit_card').length

  let ownerTxns = txns.filter((t) => t.owner === owner)
  if (options.sharedOnly) ownerTxns = ownerTxns.filter((t) => t.shared === true)

  const { spent, income: earned } = monthTotals(ownerTxns, year, month0, fx)
  const savingsRatePercent = earned > 0 ? ((earned - spent) / earned) * 100 : 0

  const netWorth = netWorthIdr(
    ownerAccounts,
    holdings.filter((h) => h.owner === owner),
    txns,
    fx,
    cryptoUsd
  )

  const topCategories = categoryBreakdown(ownerTxns, fx, year, month0).slice(0, 3)

  const goalWeightFundedIdr = goals
    .filter((g) => g.owner === owner)
    .reduce((sum, g) => sum + goalSaved(g, goals, accounts, txns, portfolioValueIdr, fx), 0)

  return {
    owner,
    accountCount,
    cardCount,
    earnedIdr: earned,
    spentIdr: spent,
    netWorthIdr: netWorth,
    savingsRatePercent,
    topCategories,
    goalWeightFundedIdr,
  }
}

export interface SettleUp {
  debtor: HouseholdOwner | null
  creditor: HouseholdOwner | null
  amountIdr: number
}

export interface SharedSummary {
  totalIdr: number
  count: number
  paidByOwner: Record<HouseholdOwner, number>
  /** Percent of totalIdr each owner paid, 0/0 guarded when totalIdr is 0. */
  paidSharePercent: Record<HouseholdOwner, number>
  /** To split 50/50: half the gap between what each owner paid, naming the debtor. Zero when equal. */
  settleUp: SettleUp
}

/** Shared-expense summary + settle-up for the given month. */
export function sharedSummary(txns: Transaction[], fx: FxToIdr, year: number, month0: number): SharedSummary {
  const sharedTxns = txns.filter((t) => t.type === 'expense' && t.shared === true && inMonth(t.date, year, month0))

  const paidByOwner: Record<HouseholdOwner, number> = { Bas: 0, Tere: 0 }
  for (const t of sharedTxns) {
    const idr = Math.abs(toIdr(t.amount, t.currency, fx))
    if (t.owner === 'Bas' || t.owner === 'Tere') paidByOwner[t.owner] += idr
  }

  const totalIdr = paidByOwner.Bas + paidByOwner.Tere

  const paidSharePercent: Record<HouseholdOwner, number> = {
    Bas: totalIdr > 0 ? (paidByOwner.Bas / totalIdr) * 100 : 0,
    Tere: totalIdr > 0 ? (paidByOwner.Tere / totalIdr) * 100 : 0,
  }

  const diff = paidByOwner.Bas - paidByOwner.Tere
  const settleUp: SettleUp =
    diff === 0
      ? { debtor: null, creditor: null, amountIdr: 0 }
      : diff > 0
        ? { debtor: 'Tere', creditor: 'Bas', amountIdr: diff / 2 }
        : { debtor: 'Bas', creditor: 'Tere', amountIdr: Math.abs(diff) / 2 }

  return { totalIdr, count: sharedTxns.length, paidByOwner, paidSharePercent, settleUp }
}

export interface NetWorthSplit {
  bas: number
  tere: number
}

/** Each owner's percentage share of the combined net worth. Negative shares clamp to 0 before splitting; guards a zero/negative combined total. */
export function netWorthContributionSplit(basNetWorthIdr: number, tereNetWorthIdr: number): NetWorthSplit {
  const bas = Math.max(0, basNetWorthIdr)
  const tere = Math.max(0, tereNetWorthIdr)
  const total = bas + tere
  if (total <= 0) return { bas: 0, tere: 0 }
  return { bas: (bas / total) * 100, tere: (tere / total) * 100 }
}

export interface HouseholdGoal {
  id: string
  name: string
  /** Goal.owner is exclusively 'Bas' | 'Tere' in the current data model — there's no shared-goal
   *  flag, so this chip is always the owner's initial. A future 'B+T' joint-goal state would need
   *  a real field on Goal; fabricating one here would violate the real-data-only constraint. */
  ownerChip: 'B' | 'T'
  progressPercent: number
}

/** Each goal with its owner chip and saved/target progress percent (0 when target is 0). */
export function goalsByOwner(
  goals: Goal[],
  accounts: Account[],
  txns: Transaction[],
  portfolioValueIdr: number,
  fx: FxToIdr
): HouseholdGoal[] {
  return goals.map((g) => ({
    id: g.id,
    name: g.name,
    ownerChip: g.owner === 'Tere' ? 'T' : 'B',
    progressPercent: g.target > 0 ? Math.round((goalSaved(g, goals, accounts, txns, portfolioValueIdr, fx) / g.target) * 100) : 0,
  }))
}

const ACCOUNT_TYPE_PRIORITY: Account['type'][] = ['bank', 'pocket', 'emoney', 'cash', 'credit_card']

function primaryAccountFor(owner: HouseholdOwner, accounts: Account[]): Account | undefined {
  const ownerAccounts = accounts.filter((a) => a.owner === owner)
  for (const type of ACCOUNT_TYPE_PRIORITY) {
    const match = ownerAccounts.find((a) => a.type === type)
    if (match) return match
  }
  return undefined
}

export interface SettleAccounts {
  from: Account | undefined
  to: Account | undefined
}

/**
 * Resolves which accounts a settle-up transfer would use: the debtor's own account (source) and
 * the creditor's own account (destination), preferring liquid account types over a credit card.
 * Either side is undefined when that owner has no account at all — the caller should disable the
 * Settle action in that case rather than creating a half-formed transfer.
 */
export function settleAccounts(debtor: HouseholdOwner, creditor: HouseholdOwner, accounts: Account[]): SettleAccounts {
  return { from: primaryAccountFor(debtor, accounts), to: primaryAccountFor(creditor, accounts) }
}

/**
 * Builds the transfer transaction a Settle action creates — debit the debtor's account, credit
 * the creditor's — matching the exact semantics `pages/add/AddTransfer.tsx` uses (same shape,
 * `type: 'transfer'`, always recorded in IDR since every household figure here is IDR-denominated).
 */
export function buildSettleTransaction(
  debtor: HouseholdOwner,
  creditor: HouseholdOwner,
  amountIdr: number,
  fromAccount: Account,
  toAccount: Account,
  id: string,
  dateISO: string
): Transaction {
  return {
    id,
    merchant: `Settle up · ${creditor}`,
    category: 'Transfer',
    categoryColor: '#A78BFA',
    account: fromAccount.name,
    accountId: fromAccount.id,
    toAccountId: toAccount.id,
    amount: Math.round(amountIdr),
    currency: 'IDR',
    date: dateISO,
    owner: debtor,
    source: 'manual',
    type: 'transfer',
  }
}
