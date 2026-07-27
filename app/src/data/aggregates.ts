import type { Account, Transaction, Holding, BudgetCategory, Goal } from './mockData'
import { toIdr, monthTotals, spentByCategory, inMonth } from './derive'
import { getFxToIdr, getCryptoUsd, getHoldingOverride, CRYPTO_IDS, type FxToIdr, type PriceOverride } from './prices'
import type { CurrencyCode } from './currency'

/** Resolves a holding's manual override, if any. Defaults to the live in-memory cache kept fresh
 *  by PricesContext; pass an explicit resolver in tests to control resolution order precisely. */
export type OverrideResolver = (holdingId: string) => PriceOverride | undefined

const LIQUID_TYPES: Account['type'][] = ['bank', 'pocket', 'emoney', 'cash']

/** The signed effect of a transaction on a given account's balance. */
export function txnDelta(t: Transaction, accountId: string): number {
  if (t.type === 'transfer') {
    return (t.accountId === accountId ? -t.amount : 0) + (t.toAccountId === accountId ? t.amount : 0)
  }
  // expense/income: amount is already signed (negative for expense, positive for income).
  return t.accountId === accountId ? t.amount : 0
}

/**
 * An account's balance, derived from its opening balance plus every ledger transaction that
 * touches it. Assumes each transaction leg's currency equals the account's currency
 * (cross-currency transfer legs are out of scope for now).
 */
export function accountBalance(account: Account, txns: Transaction[]): number {
  let total = account.openingBalance
  for (const t of txns) {
    total += txnDelta(t, account.id)
  }
  return total
}

/** Sum of liquid account balances (bank, pocket, emoney, cash), converted to IDR. Excludes credit cards. */
export function cashOnHandIdr(accounts: Account[], txns: Transaction[], fx: FxToIdr): number {
  let total = 0
  for (const a of accounts) {
    if (!LIQUID_TYPES.includes(a.type)) continue
    total += toIdr(accountBalance(a, txns), a.currency, fx)
  }
  return total
}

/** Sum of what's owed on credit cards (negative balances), converted to IDR. */
export function debtIdr(accounts: Account[], txns: Transaction[], fx: FxToIdr): number {
  let total = 0
  for (const a of accounts) {
    if (a.type === 'credit_card') {
      const balance = accountBalance(a, txns)
      if (balance < 0) total += toIdr(Math.abs(balance), a.currency, fx)
    }
  }
  return total
}

export interface CreditCardUsage {
  /** Utilization as a percent of the card's limit (can exceed 100 if overspent). */
  percent: number
  /** Remaining headroom before hitting the limit, in the card's own currency (negative if over). */
  available: number
}

/**
 * Credit-card utilization derived from its balance and limit. Returns `null` when the card has no
 * usable limit (undefined, zero, or negative) instead of dividing by it — `AddAccountForm` now
 * requires a positive limit on creation, but older/edited data can still lack one, and a bare
 * `balance / creditLimit!` renders `Infinity%`/`NaN%` and a `width: Infinity%` progress bar.
 */
export function creditCardUsage(balance: number, creditLimit: number | undefined): CreditCardUsage | null {
  if (creditLimit === undefined || creditLimit <= 0) return null
  const used = Math.abs(balance)
  return { percent: (used / creditLimit) * 100, available: creditLimit - used }
}

export interface MoneyMapPocket {
  account: Account
  /** Balance in the pocket's own currency. */
  balance: number
  balanceIdr: number
}

export interface MoneyMapEntry {
  account: Account
  /** Balance in the account's own currency. */
  balance: number
  balanceIdr: number
  pockets: MoneyMapPocket[]
}

export interface MoneyMap {
  entries: MoneyMapEntry[]
  /** Same figure as `cashOnHandIdr(accounts, txns, fx)` — the Dashboard's cash-on-hand number. */
  totalIdr: number
}

/**
 * Groups the liquid accounts (bank/pocket/emoney/cash — see `LIQUID_TYPES`) for the Accounts
 * page's money map. Each top-level account carries the child pockets whose `parentId` points at
 * it, nested underneath. A pocket whose parent isn't present in `accounts` (e.g. it belongs to
 * the other owner and got filtered out) surfaces as its own top-level entry instead of being
 * silently dropped. Credit cards are excluded (shown in their own panel).
 *
 * `totalIdr` is computed via `cashOnHandIdr`, so the money map's total can never drift from the
 * figure the Dashboard shows for the same accounts/txns/fx.
 */
export function moneyMap(accounts: Account[], txns: Transaction[], fx: FxToIdr): MoneyMap {
  const liquid = accounts.filter((a) => LIQUID_TYPES.includes(a.type))
  const liquidIds = new Set(liquid.map((a) => a.id))
  const pocketsByParent = new Map<string, Account[]>()
  for (const a of liquid) {
    if (a.parentId && liquidIds.has(a.parentId)) {
      const list = pocketsByParent.get(a.parentId) ?? []
      list.push(a)
      pocketsByParent.set(a.parentId, list)
    }
  }
  const topLevel = liquid.filter((a) => !a.parentId || !liquidIds.has(a.parentId))
  const entries: MoneyMapEntry[] = topLevel.map((account) => {
    const balance = accountBalance(account, txns)
    return {
      account,
      balance,
      balanceIdr: toIdr(balance, account.currency, fx),
      pockets: (pocketsByParent.get(account.id) ?? []).map((p) => {
        const pBalance = accountBalance(p, txns)
        return { account: p, balance: pBalance, balanceIdr: toIdr(pBalance, p.currency, fx) }
      }),
    }
  })
  return { entries, totalIdr: cashOnHandIdr(accounts, txns, fx) }
}

export interface HoldingValue {
  holding: Holding
  valueIdr: number
  investedIdr: number
  gainIdr: number
  gainPercent: number
  /** True only when a live crypto feed price was used (unaffected by a manual override). */
  live: boolean
  /** Resolution order: manual override > live feed > the stored `currentValue` fallback. */
  source: 'manual' | 'live' | 'fallback'
  /** When `source === 'manual'`, the override's `setAt` — for the 7-day staleness reminder. */
  overrideSetAt: number | null
  /**
   * The resolved value in its OWN native currency — same resolution order as `valueIdr`
   * (manual override > live feed > stored `currentValue`), so a caller that shows a native total
   * next to the IDR total (e.g. `byCurrencyBreakdown`) can never have the two diverge (see I6).
   */
  nativeValue: number
  /** The currency `nativeValue` is actually denominated in — the override's own currency when
   *  `source === 'manual'`, never assumed to equal `holding.priceCurrency`. */
  nativeCurrency: CurrencyCode
}

/**
 * Values a single holding in IDR. Resolution order: a manual override (set by the user for
 * symbols with no free price feed) beats a live crypto price beats the stored `currentValue`
 * fallback. `overrideFor` defaults to the live in-memory override cache kept fresh by
 * PricesContext; tests pass an explicit resolver instead of touching that module state.
 */
export function holdingValue(
  h: Holding,
  fx: FxToIdr,
  cryptoUsd: (coinId: string) => number | undefined,
  overrideFor: OverrideResolver = getHoldingOverride
): HoldingValue {
  const investedIdr = toIdr(h.invested, h.priceCurrency, fx)
  const override = overrideFor(h.id)

  let valueIdr: number
  let live: boolean
  let source: HoldingValue['source']
  let nativeValue: number
  let nativeCurrency: CurrencyCode

  if (override) {
    valueIdr = toIdr(override.value, override.currency, fx)
    live = false
    source = 'manual'
    nativeValue = override.value
    nativeCurrency = override.currency
  } else {
    const coinId = h.assetClass === 'Crypto' ? CRYPTO_IDS[h.id] : undefined
    const livePrice = coinId ? cryptoUsd(coinId) : undefined

    if (h.assetClass === 'Crypto' && coinId && typeof livePrice === 'number') {
      const nativeUsd = h.quantity * livePrice
      valueIdr = toIdr(nativeUsd, 'USD', fx)
      live = true
      source = 'live'
      nativeValue = nativeUsd
      nativeCurrency = 'USD'
    } else {
      valueIdr = toIdr(h.currentValue, h.priceCurrency, fx)
      live = false
      source = 'fallback'
      nativeValue = h.currentValue
      nativeCurrency = h.priceCurrency
    }
  }

  const gainIdr = valueIdr - investedIdr
  const gainPercent = investedIdr > 0 ? (gainIdr / investedIdr) * 100 : 0

  return {
    holding: h,
    valueIdr,
    investedIdr,
    gainIdr,
    gainPercent,
    live,
    source,
    overrideSetAt: override?.setAt ?? null,
    nativeValue,
    nativeCurrency,
  }
}

export interface PortfolioTotals {
  currentValueIdr: number
  investedIdr: number
  gainIdr: number
  gainPercent: number
}

export function portfolioTotals(
  holdings: Holding[],
  fx: FxToIdr,
  cryptoUsd: (coinId: string) => number | undefined,
  overrideFor: OverrideResolver = getHoldingOverride
): PortfolioTotals {
  let currentValueIdr = 0
  let investedIdr = 0
  for (const h of holdings) {
    const v = holdingValue(h, fx, cryptoUsd, overrideFor)
    currentValueIdr += v.valueIdr
    investedIdr += v.investedIdr
  }
  const gainIdr = currentValueIdr - investedIdr
  const gainPercent = investedIdr > 0 ? (gainIdr / investedIdr) * 100 : 0
  return { currentValueIdr, investedIdr, gainIdr, gainPercent }
}

export function netWorthIdr(
  accounts: Account[],
  holdings: Holding[],
  txns: Transaction[],
  fx: FxToIdr,
  cryptoUsd: (coinId: string) => number | undefined,
  overrideFor: OverrideResolver = getHoldingOverride
): number {
  return (
    cashOnHandIdr(accounts, txns, fx) -
    debtIdr(accounts, txns, fx) +
    portfolioTotals(holdings, fx, cryptoUsd, overrideFor).currentValueIdr
  )
}

export interface SpendingBreakdownItem {
  name: string
  color: string
  amount: number
  percent: number
}

export interface MonthlySpending {
  spent: number
  budget: number
  percent: number
  breakdown: SpendingBreakdownItem[]
}

const FALLBACK_CATEGORY_COLOR = '#8E8E99'

export function monthlySpending(
  txns: Transaction[],
  budgets: BudgetCategory[],
  fx: FxToIdr,
  year: number,
  month0: number
): MonthlySpending {
  const { spent } = monthTotals(txns, year, month0, fx)
  const budget = budgets.reduce((sum, b) => sum + b.budget, 0)
  const percent = budget > 0 ? Math.round((spent / budget) * 100) : 0

  const byCategory = spentByCategory(txns, year, month0, fx)
  const breakdown: SpendingBreakdownItem[] = Object.entries(byCategory)
    .filter(([, amount]) => amount > 0)
    .map(([name, amount]) => {
      const match = budgets.find((b) => b.name === name)
      return {
        name,
        color: match?.color ?? FALLBACK_CATEGORY_COLOR,
        amount,
        percent: spent > 0 ? Math.round((amount / spent) * 100) : 0,
      }
    })
    .sort((a, b) => b.amount - a.amount)

  return { spent, budget, percent, breakdown }
}

export interface EnvelopePace {
  /** Days remaining in the month *after* today — 0 on the last day of the month. */
  daysLeft: number
  /** Month-end spend projected from the elapsed-day run rate. */
  projectedIdr: number
  overBudget: boolean
}

/**
 * Projects month-end spend from the elapsed-day run rate, and days remaining — only meaningful
 * while viewing the month currently in progress. Returns `null` for a past or future month, since
 * "on pace" and "days left" don't mean anything outside the month actually happening right now.
 */
export function budgetEnvelopePace(
  spent: number,
  budget: number,
  year: number,
  month0: number,
  now: Date = new Date()
): EnvelopePace | null {
  if (year !== now.getFullYear() || month0 !== now.getMonth()) return null
  const totalDays = new Date(year, month0 + 1, 0).getDate()
  const dayOfMonth = now.getDate()
  const daysLeft = Math.max(0, totalDays - dayOfMonth)
  const projectedIdr = dayOfMonth > 0 ? Math.round((spent / dayOfMonth) * totalDays) : spent
  return { daysLeft, projectedIdr, overBudget: budget > 0 && projectedIdr > budget }
}

export function incomeThisMonthIdr(txns: Transaction[], fx: FxToIdr, year: number, month0: number): number {
  let total = 0
  for (const t of txns) {
    if (t.type !== 'income' || !inMonth(t.date, year, month0)) continue
    total += toIdr(t.amount, t.currency, fx)
  }
  return total
}

/** Returns budgets with `spent` overridden by ledger-derived per-category totals for the given month. */
export function budgetsWithDerivedSpent(
  budgets: BudgetCategory[],
  txns: Transaction[],
  fx: FxToIdr,
  year: number,
  month0: number
): BudgetCategory[] {
  const byCategory = spentByCategory(txns, year, month0, fx)
  return budgets.map((b) => ({ ...b, spent: byCategory[b.name] ?? 0 }))
}

/**
 * A goal's saved amount, derived per its exclusive backing kind:
 * - manual: the stored `saved` value.
 * - pocket: the derived balance of `pocketAccountId`, converted to IDR (0 if unresolved).
 * - portfolio: the goal's weighted share of `portfolioValueIdr`, weighted against only the other
 *   portfolio-backed goals (0 if that denominator is 0).
 */
export function goalSaved(
  goal: Goal,
  goals: Goal[],
  accounts: Account[],
  txns: Transaction[],
  portfolioValueIdr: number,
  fx: FxToIdr
): number {
  if (goal.backing === 'manual') return goal.saved

  if (goal.backing === 'pocket') {
    const pocket = accounts.find((a) => a.id === goal.pocketAccountId)
    if (!pocket) return 0
    return toIdr(accountBalance(pocket, txns), pocket.currency, fx)
  }

  // portfolio
  const denom = goals.filter((g) => g.backing === 'portfolio').reduce((sum, g) => sum + g.weight, 0)
  if (denom <= 0) return 0
  return (goal.weight / denom) * portfolioValueIdr
}

export interface GoalMonthlyTarget {
  goalId: string
  monthlyTarget: number
}

/**
 * Splits a savings pot (incomeIdr * rate%) across goals proportional to their weight.
 * Returns one entry per goal; all entries are 0 when total weight is 0.
 */
export function savingsPlan(goals: Goal[], incomeIdr: number, rate = 20): GoalMonthlyTarget[] {
  const pot = incomeIdr * (rate / 100)
  const totalWeight = goals.reduce((sum, g) => sum + g.weight, 0)
  return goals.map((g) => ({
    goalId: g.id,
    monthlyTarget: totalWeight > 0 ? (g.weight / totalWeight) * pot : 0,
  }))
}

/** The only function that touches the live price services — pages call this to get current fx + crypto inputs. */
export function liveInputs(): { fx: FxToIdr; cryptoUsd: (coinId: string) => number | undefined } {
  return { fx: getFxToIdr(), cryptoUsd: (id: string) => getCryptoUsd(id) }
}
