import type { Account, Transaction, Holding, BudgetCategory, Goal } from './mockData'
import { toIdr, monthTotals, spentByCategory, inMonth } from './derive'
import { getFxToIdr, getCryptoUsd, CRYPTO_IDS, type FxToIdr } from './prices'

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

export interface HoldingValue {
  holding: Holding
  valueIdr: number
  investedIdr: number
  gainIdr: number
  gainPercent: number
  live: boolean
}

/**
 * Values a single holding in IDR. Crypto holdings use a live price when the
 * resolver has one; otherwise (and for all other asset classes) the stored
 * currentValue is used.
 */
export function holdingValue(
  h: Holding,
  fx: FxToIdr,
  cryptoUsd: (coinId: string) => number | undefined
): HoldingValue {
  const investedIdr = toIdr(h.invested, h.priceCurrency, fx)

  let valueIdr: number
  let live: boolean

  const coinId = h.assetClass === 'Crypto' ? CRYPTO_IDS[h.id] : undefined
  const livePrice = coinId ? cryptoUsd(coinId) : undefined

  if (h.assetClass === 'Crypto' && coinId && typeof livePrice === 'number') {
    const nativeUsd = h.quantity * livePrice
    valueIdr = toIdr(nativeUsd, 'USD', fx)
    live = true
  } else {
    valueIdr = toIdr(h.currentValue, h.priceCurrency, fx)
    live = false
  }

  const gainIdr = valueIdr - investedIdr
  const gainPercent = investedIdr > 0 ? (gainIdr / investedIdr) * 100 : 0

  return { holding: h, valueIdr, investedIdr, gainIdr, gainPercent, live }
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
  cryptoUsd: (coinId: string) => number | undefined
): PortfolioTotals {
  let currentValueIdr = 0
  let investedIdr = 0
  for (const h of holdings) {
    const v = holdingValue(h, fx, cryptoUsd)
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
  cryptoUsd: (coinId: string) => number | undefined
): number {
  return (
    cashOnHandIdr(accounts, txns, fx) -
    debtIdr(accounts, txns, fx) +
    portfolioTotals(holdings, fx, cryptoUsd).currentValueIdr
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
