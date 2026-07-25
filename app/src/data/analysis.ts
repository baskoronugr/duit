/**
 * Analysis data layer — pure aggregation functions that feed the `/analysis` screen's charts.
 * All inputs are explicit (transactions, fx map, live crypto resolver, etc.); nothing here touches
 * localStorage or a live price service. Reuses `derive`/`aggregates` helpers instead of
 * reimplementing FX conversion or derivation. All money is expressed in IDR.
 */
import type { Account, Transaction, Holding, BudgetCategory } from './mockData'
import type { Snapshot } from './snapshots'
import type { FxToIdr } from './prices'
import { monthTotals, spentByCategory } from './derive'
import { holdingValue, netWorthIdr, budgetsWithDerivedSpent } from './aggregates'
import { CATEGORIES } from './categories'

const FALLBACK_CATEGORY_COLOR = '#8E8E99'

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function monthKey(year: number, month0: number): string {
  return `${year}-${String(month0 + 1).padStart(2, '0')}`
}

export interface MonthPoint {
  month: string
  label: string
  spent: number
  income: number
  net: number
}

/** Per-month spend/income/net for the last `months` calendar months up to (and including) `now`, oldest to newest. */
export function spendingTrend(
  txns: Transaction[],
  fx: FxToIdr,
  months = 6,
  now: Date = new Date()
): MonthPoint[] {
  const anchorYear = now.getFullYear()
  const anchorMonth0 = now.getMonth()
  const points: MonthPoint[] = []

  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(anchorYear, anchorMonth0 - i, 1)
    const year = d.getFullYear()
    const month0 = d.getMonth()
    const { spent, income } = monthTotals(txns, year, month0, fx)
    points.push({
      month: monthKey(year, month0),
      label: MONTH_LABELS[month0],
      spent,
      income,
      net: income - spent,
    })
  }

  return points
}

export interface CategorySlice {
  name: string
  color: string
  amount: number
  share: number
}

/** This-month spend broken down by canonical category, sorted by amount descending. */
export function categoryBreakdown(txns: Transaction[], fx: FxToIdr, year: number, month0: number): CategorySlice[] {
  const byCategory = spentByCategory(txns, year, month0, fx)
  const total = Object.values(byCategory).reduce((sum, amount) => sum + amount, 0)

  return Object.entries(byCategory)
    .map(([name, amount]) => ({
      name,
      color: CATEGORIES.find((c) => c.name === name)?.color ?? FALLBACK_CATEGORY_COLOR,
      amount,
      share: total > 0 ? (amount / total) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount)
}

export interface BudgetPerf {
  name: string
  color: string
  spent: number
  budget: number
  pct: number
  over: boolean
}

/** Per-category ledger-derived spend vs budget, with usage % and an over-budget flag. */
export function budgetPerformance(
  budgets: BudgetCategory[],
  txns: Transaction[],
  fx: FxToIdr,
  year: number,
  month0: number
): BudgetPerf[] {
  return budgetsWithDerivedSpent(budgets, txns, fx, year, month0).map((b) => ({
    name: b.name,
    color: b.color,
    spent: b.spent,
    budget: b.budget,
    pct: b.budget > 0 ? Math.round((b.spent / b.budget) * 100) : 0,
    over: b.spent > b.budget,
  }))
}

export interface AllocSlice {
  assetClass: string
  valueIdr: number
  share: number
  gainPct: number
}

/** Portfolio value grouped by asset class: share of total value + gain % per class, sorted by value descending. */
export function portfolioAllocation(
  holdings: Holding[],
  fx: FxToIdr,
  cryptoUsd: (coinId: string) => number | undefined
): AllocSlice[] {
  const groups = new Map<string, { valueIdr: number; investedIdr: number }>()

  for (const h of holdings) {
    const v = holdingValue(h, fx, cryptoUsd)
    const g = groups.get(h.assetClass) ?? { valueIdr: 0, investedIdr: 0 }
    g.valueIdr += v.valueIdr
    g.investedIdr += v.investedIdr
    groups.set(h.assetClass, g)
  }

  const total = Array.from(groups.values()).reduce((sum, g) => sum + g.valueIdr, 0)

  return Array.from(groups.entries())
    .map(([assetClass, g]) => ({
      assetClass,
      valueIdr: g.valueIdr,
      share: total > 0 ? (g.valueIdr / total) * 100 : 0,
      gainPct: g.investedIdr > 0 ? ((g.valueIdr - g.investedIdr) / g.investedIdr) * 100 : 0,
    }))
    .sort((a, b) => b.valueIdr - a.valueIdr)
}

export interface TrendPoint {
  month: string
  netWorthIdr: number
  portfolioIdr: number
  cashIdr: number
  debtIdr: number
}

/** Net-worth/cash/portfolio/debt trend from recorded snapshots, sorted by month ascending. */
export function netWorthTrend(snapshots: Snapshot[]): TrendPoint[] {
  return [...snapshots]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((s) => ({
      month: s.month,
      netWorthIdr: s.netWorthIdr,
      portfolioIdr: s.portfolioIdr,
      cashIdr: s.cashIdr,
      debtIdr: s.debtIdr,
    }))
}

export interface SankeyNode {
  id: string
  label: string
  color: string
  value: number
}

export interface SankeyLink {
  source: string
  target: string
  value: number
  color: string
}

export interface SankeyData {
  nodes: SankeyNode[]
  links: SankeyLink[]
}

const SANKEY_INCOME_COLOR = '#34D399'
const SANKEY_SPENT_COLOR = '#F87171'
const SANKEY_SAVED_COLOR = '#2DD4BF'

/**
 * This-month cash flow as a 3-column Sankey: Income splits into Spent vs Saved/Left, and Spent
 * fans out into its top spending categories. `budgets` isn't needed for this model (categories
 * come from actual ledger spend, not budget targets) but is accepted to match the call sites'
 * shape and leave room for a future "vs budget" flow variant.
 */
export function cashFlowSankey(
  txns: Transaction[],
  _budgets: BudgetCategory[],
  fx: FxToIdr,
  year: number,
  month0: number
): SankeyData {
  const { income, spent } = monthTotals(txns, year, month0, fx)
  const saved = Math.max(0, income - spent)

  if (income <= 0 && spent <= 0) return { nodes: [], links: [] }

  const categories = categoryBreakdown(txns, fx, year, month0).filter((c) => c.amount > 0)

  const nodes: SankeyNode[] = [{ id: 'income', label: 'Income', color: SANKEY_INCOME_COLOR, value: income }]
  const links: SankeyLink[] = []

  if (spent > 0) {
    nodes.push({ id: 'spent', label: 'Spent', color: SANKEY_SPENT_COLOR, value: spent })
    links.push({ source: 'income', target: 'spent', value: spent, color: SANKEY_SPENT_COLOR })
  }
  if (saved > 0) {
    nodes.push({ id: 'saved', label: 'Saved', color: SANKEY_SAVED_COLOR, value: saved })
    links.push({ source: 'income', target: 'saved', value: saved, color: SANKEY_SAVED_COLOR })
  }
  for (const c of categories) {
    const id = `cat:${c.name}`
    nodes.push({ id, label: c.name, color: c.color, value: c.amount })
    links.push({ source: 'spent', target: id, value: c.amount, color: c.color })
  }

  return { nodes, links }
}

export interface OwnerStat {
  owner: string
  spent: number
  netWorthIdr: number
}

const OWNERS: Array<'Bas' | 'Tere'> = ['Bas', 'Tere']

/** Bas vs Tere this-month spend (shared expenses counted for both) + net worth split by owned accounts/holdings. */
export function ownerComparison(
  accounts: Account[],
  holdings: Holding[],
  txns: Transaction[],
  fx: FxToIdr,
  cryptoUsd: (coinId: string) => number | undefined,
  year: number,
  month0: number
): OwnerStat[] {
  return OWNERS.map((owner) => {
    const ownerTxns = txns.filter((t) => t.owner === owner || t.shared)
    const { spent } = monthTotals(ownerTxns, year, month0, fx)
    const netWorth = netWorthIdr(
      accounts.filter((a) => a.owner === owner),
      holdings.filter((h) => h.owner === owner),
      txns,
      fx,
      cryptoUsd
    )
    return { owner, spent, netWorthIdr: netWorth }
  })
}
