/**
 * Analysis data layer — pure aggregation functions that feed the `/analysis` screen's charts.
 * All inputs are explicit (transactions, fx map, live crypto resolver, etc.); nothing here touches
 * localStorage or a live price service. Reuses `derive`/`aggregates` helpers instead of
 * reimplementing FX conversion or derivation. All money is expressed in IDR.
 */
import type { Account, Transaction, Holding, BudgetCategory } from './mockData'
import type { Snapshot } from './snapshots'
import type { FxToIdr } from './prices'
import { getHoldingOverride } from './prices'
import type { CurrencyCode } from './currency'
import { monthTotals, toIdr, matchesOwner } from './derive'
import { holdingValue, netWorthIdr, budgetsWithDerivedSpent, accountBalance, type OverrideResolver } from './aggregates'
import { CATEGORIES, canonicalCategory } from './categories'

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
  return spendingBuckets(txns, fx, 'monthly', months, now).map((b) => ({
    month: b.key,
    label: b.label,
    spent: b.spent,
    income: b.income,
    net: b.net,
  }))
}

export type Granularity = 'daily' | 'weekly' | 'monthly' | 'yearly'

export interface TrendBucket {
  /** Stable sortable id: 'YYYY-MM-DD' (daily/weekly, week keyed by its Monday), 'YYYY-MM' (monthly), 'YYYY' (yearly). */
  key: string
  /** Short axis label, e.g. '20 Jul' / 'Jul' / '2026'. */
  label: string
  /** Human-readable period range, e.g. 'Monday, 20 Jul 2026' / '13 Jul – 19 Jul' / 'Jul 2026' / '2026'. */
  rangeLabel: string
  /** Inclusive start date, 'YYYY-MM-DD' (local calendar day). */
  startISO: string
  /** Inclusive end date, 'YYYY-MM-DD' — clipped to `now` for the most recent (partial) bucket. */
  endISO: string
  spent: number
  income: number
  net: number
}

const DEFAULT_BUCKET_COUNT: Record<Granularity, number> = { daily: 14, weekly: 8, monthly: 6, yearly: 5 }

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function dateOnly(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

/** Monday-aligned start of the (Mon-Sun) week containing `d`. */
function startOfWeek(d: Date): Date {
  const mondayOffset = (d.getDay() + 6) % 7
  return addDays(dateOnly(d), -mondayOffset)
}

/** Sum of expense/income within `[startISO, endISO]` inclusive — transaction dates compare as plain 'YYYY-MM-DD' strings. */
function rangeTotals(txns: Transaction[], startISO: string, endISO: string, fx: FxToIdr): { spent: number; income: number } {
  let spent = 0
  let income = 0
  for (const t of txns) {
    const day = t.date.slice(0, 10)
    if (day < startISO || day > endISO) continue
    const idr = toIdr(t.amount, t.currency, fx)
    if (t.type === 'income') income += Math.max(0, idr)
    else if (t.type === 'expense') spent += Math.abs(idr)
  }
  return { spent, income }
}

/**
 * Buckets `txns` into `count` consecutive periods of `granularity`, ending at (and including)
 * `now`, oldest to newest. Every bucket except the most recent spans its full natural period
 * (e.g. the 1st to the last day of a month); the most recent bucket is clipped to `now` since its
 * period hasn't fully elapsed yet — this also excludes any same-period transaction dated after
 * `now` (see the "partial bucket" test cases).
 */
export function spendingBuckets(
  txns: Transaction[],
  fx: FxToIdr,
  granularity: Granularity,
  count: number = DEFAULT_BUCKET_COUNT[granularity],
  now: Date = new Date()
): TrendBucket[] {
  const today = dateOnly(now)
  const buckets: TrendBucket[] = []

  for (let i = count - 1; i >= 0; i--) {
    let start: Date
    let naturalEnd: Date
    let key: string
    let label: string
    let rangeLabel: string

    if (granularity === 'daily') {
      const d = addDays(today, -i)
      start = d
      naturalEnd = d
      key = ymd(d)
      label = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
      rangeLabel = d.toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' })
    } else if (granularity === 'weekly') {
      start = addDays(startOfWeek(today), -7 * i)
      naturalEnd = addDays(start, 6)
      key = ymd(start)
      label = start.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
      rangeLabel = `${label} – ${naturalEnd.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}`
    } else if (granularity === 'yearly') {
      const year = today.getFullYear() - i
      start = new Date(year, 0, 1)
      naturalEnd = new Date(year, 11, 31)
      key = String(year)
      label = String(year)
      rangeLabel = String(year)
    } else {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1)
      const year = d.getFullYear()
      const month0 = d.getMonth()
      start = new Date(year, month0, 1)
      naturalEnd = new Date(year, month0 + 1, 0)
      key = monthKey(year, month0)
      label = MONTH_LABELS[month0]
      rangeLabel = `${MONTH_LABELS[month0]} ${year}`
    }

    const end = i === 0 && today < naturalEnd ? today : naturalEnd
    const { spent, income } = rangeTotals(txns, ymd(start), ymd(end), fx)
    buckets.push({ key, label, rangeLabel, startISO: ymd(start), endISO: ymd(end), spent, income, net: income - spent })
  }

  return buckets
}

export interface CategorySlice {
  name: string
  color: string
  amount: number
  share: number
}

function categorySlicesFromAmounts(byCategory: Record<string, number>): CategorySlice[] {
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

function amountsByCategoryInRange(txns: Transaction[], startISO: string, endISO: string, fx: FxToIdr): Record<string, number> {
  const out: Record<string, number> = {}
  for (const t of txns) {
    if (t.type !== 'expense') continue
    const day = t.date.slice(0, 10)
    if (day < startISO || day > endISO) continue
    const category = canonicalCategory(t.category)
    out[category] = (out[category] ?? 0) + Math.abs(toIdr(t.amount, t.currency, fx))
  }
  return out
}

/** This-period spend broken down by canonical category, sorted by amount descending, for an explicit inclusive date range. */
export function categoryBreakdownForRange(txns: Transaction[], fx: FxToIdr, startISO: string, endISO: string): CategorySlice[] {
  return categorySlicesFromAmounts(amountsByCategoryInRange(txns, startISO, endISO, fx))
}

/** This-month spend broken down by canonical category — a thin wrapper over `categoryBreakdownForRange` for the calendar month `[year, month0]`. */
export function categoryBreakdown(txns: Transaction[], fx: FxToIdr, year: number, month0: number): CategorySlice[] {
  const start = new Date(year, month0, 1)
  const end = new Date(year, month0 + 1, 0)
  return categoryBreakdownForRange(txns, fx, ymd(start), ymd(end))
}

export interface CategorySliceWithDelta extends CategorySlice {
  /**
   * % change vs the previous period. Three distinct states:
   * - `null` — there's genuinely no prior bucket to compare against (this is the first/oldest
   *   bucket in the range).
   * - `'new'` — a prior bucket exists, but this category had zero spend in it while the current
   *   period has spend: a real signal (a brand-new category), not "no data".
   * - `number` — the prior bucket had spend in this category; the usual %-change.
   */
  deltaPct: number | null | 'new'
}

/** `previous === undefined` means the prior bucket existed but had zero spend in this category (see call site). */
function periodDeltaPct(current: number, previous: number | undefined): number | null | 'new' {
  if (previous === undefined || previous <= 0) return current > 0 ? 'new' : null
  return ((current - previous) / previous) * 100
}

/**
 * `categoryBreakdownForRange` for `buckets[activeIndex]`, each row annotated with its
 * period-over-period % change vs `buckets[activeIndex - 1]`. `buckets[0]` (the first/oldest
 * bucket in the range) has no prior bucket at all, so every row's delta is `null` there. When a
 * prior bucket exists but simply had zero spend in a given category, that row's delta is `'new'`
 * instead — distinct from "nothing to compare against".
 */
export function categoryBreakdownWithDelta(
  txns: Transaction[],
  fx: FxToIdr,
  buckets: TrendBucket[],
  activeIndex: number
): CategorySliceWithDelta[] {
  const active = buckets[activeIndex]
  if (!active) return []
  const current = categoryBreakdownForRange(txns, fx, active.startISO, active.endISO)
  const prevBucket = activeIndex > 0 ? buckets[activeIndex - 1] : undefined
  const previous = prevBucket ? categoryBreakdownForRange(txns, fx, prevBucket.startISO, prevBucket.endISO) : null

  return current.map((c) => ({
    ...c,
    deltaPct: previous ? periodDeltaPct(c.amount, previous.find((p) => p.name === c.name)?.amount) : null,
  }))
}

export interface MerchantStat {
  name: string
  count: number
  total: number
}

export interface CategoryDeepDive {
  name: string
  color: string
  amount: number
  share: number
  deltaPct: number | null | 'new'
  /** Spend for this category over the up-to-6 buckets ending at (and including) the active one, oldest to newest. */
  sparkline: number[]
  merchants: MerchantStat[]
  txnCount: number
}

const TOP_MERCHANTS_LIMIT = 5
const SPARKLINE_PERIODS = 6

function categoryAmountInRange(txns: Transaction[], categoryName: string, startISO: string, endISO: string, fx: FxToIdr): number {
  let total = 0
  for (const t of txns) {
    if (t.type !== 'expense' || canonicalCategory(t.category) !== categoryName) continue
    const day = t.date.slice(0, 10)
    if (day < startISO || day > endISO) continue
    total += Math.abs(toIdr(t.amount, t.currency, fx))
  }
  return total
}

/**
 * Deep-dive stats for one category at `buckets[activeIndex]`: period total/share/delta (via
 * `categoryBreakdownWithDelta`), a trend sparkline over the last up-to-`SPARKLINE_PERIODS`
 * buckets, and its top merchants by spend within the active period.
 */
export function categoryDeepDive(
  txns: Transaction[],
  fx: FxToIdr,
  categoryName: string,
  buckets: TrendBucket[],
  activeIndex: number
): CategoryDeepDive {
  const active = buckets[activeIndex]
  const withDelta = categoryBreakdownWithDelta(txns, fx, buckets, activeIndex)
  const entry = withDelta.find((c) => c.name === categoryName)
  const color = entry?.color ?? CATEGORIES.find((c) => c.name === categoryName)?.color ?? FALLBACK_CATEGORY_COLOR

  const sparkStart = Math.max(0, activeIndex - (SPARKLINE_PERIODS - 1))
  const sparkline = active
    ? buckets.slice(sparkStart, activeIndex + 1).map((b) => categoryAmountInRange(txns, categoryName, b.startISO, b.endISO, fx))
    : []

  const merchantMap = new Map<string, MerchantStat>()
  let txnCount = 0
  if (active) {
    for (const t of txns) {
      if (t.type !== 'expense' || canonicalCategory(t.category) !== categoryName) continue
      const day = t.date.slice(0, 10)
      if (day < active.startISO || day > active.endISO) continue
      txnCount += 1
      const amt = Math.abs(toIdr(t.amount, t.currency, fx))
      const existing = merchantMap.get(t.merchant) ?? { name: t.merchant, count: 0, total: 0 }
      existing.count += 1
      existing.total += amt
      merchantMap.set(t.merchant, existing)
    }
  }
  const merchants = [...merchantMap.values()].sort((a, b) => b.total - a.total).slice(0, TOP_MERCHANTS_LIMIT)

  return {
    name: categoryName,
    color,
    amount: entry?.amount ?? 0,
    share: entry?.share ?? 0,
    deltaPct: entry?.deltaPct ?? null,
    sparkline,
    merchants,
    txnCount,
  }
}

export interface CurrencyGroup {
  currency: CurrencyCode
  /** Sum in the currency's own units (account balances + holding values, unconverted). */
  nativeTotal: number
  idrTotal: number
  /** Share of the combined IDR total across all currency groups. */
  share: number
}

/**
 * Account balances + holding values grouped by native currency (an account's `currency`, or a
 * holding's live-priced currency — USD for crypto with a live price, else `priceCurrency`).
 * Each group carries its native-currency total alongside the IDR-equivalent. Only currencies
 * actually present in `accounts`/`holdings` are returned — no forced full-currency-list.
 */
export function byCurrencyBreakdown(
  accounts: Account[],
  holdings: Holding[],
  txns: Transaction[],
  fx: FxToIdr,
  cryptoUsd: (coinId: string) => number | undefined,
  overrideFor: OverrideResolver = getHoldingOverride
): CurrencyGroup[] {
  const native = new Map<CurrencyCode, number>()
  const idr = new Map<CurrencyCode, number>()

  for (const a of accounts) {
    const balance = accountBalance(a, txns)
    native.set(a.currency, (native.get(a.currency) ?? 0) + balance)
    idr.set(a.currency, (idr.get(a.currency) ?? 0) + toIdr(balance, a.currency, fx))
  }

  for (const h of holdings) {
    // `nativeValue`/`nativeCurrency` come straight off `holdingValue`'s own resolution — manual
    // override > live feed > stored `currentValue` — the SAME order used to compute `valueIdr`,
    // so the two totals can never diverge, and a holding is bucketed by whatever currency its
    // resolved value is actually denominated in, not the (possibly stale) `priceCurrency` (I6).
    const v = holdingValue(h, fx, cryptoUsd, overrideFor)
    const currency = v.nativeCurrency
    native.set(currency, (native.get(currency) ?? 0) + v.nativeValue)
    idr.set(currency, (idr.get(currency) ?? 0) + v.valueIdr)
  }

  const totalIdr = [...idr.values()].reduce((sum, v) => sum + v, 0)

  return [...native.keys()]
    .map((currency) => ({
      currency,
      nativeTotal: native.get(currency) ?? 0,
      idrTotal: idr.get(currency) ?? 0,
      share: totalIdr > 0 ? ((idr.get(currency) ?? 0) / totalIdr) * 100 : 0,
    }))
    .sort((a, b) => b.idrTotal - a.idrTotal)
}

function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

export const CATEGORY_CSV_HEADERS = ['Category', 'Amount (IDR)', 'Share %', 'Change %']

/** Renders category rows (with their period-over-period delta) as CSV text — backs Analysis's "Export CSV". */
export function categoriesToCsv(categories: CategorySliceWithDelta[]): string {
  const rows = categories.map((c) => [
    c.name,
    String(Math.round(c.amount)),
    c.share.toFixed(1),
    c.deltaPct === null ? '' : c.deltaPct === 'new' ? 'New' : c.deltaPct.toFixed(1),
  ])
  return [CATEGORY_CSV_HEADERS, ...rows].map((row) => row.map(csvField).join(',')).join('\r\n')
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

/** The recorded Snapshot for one specific calendar month (`month0` is 0-indexed, matching
 *  `Date.getMonth()`), or undefined when the household has no snapshot for that month — a fresh
 *  install, or a month before the app started tracking. Used to find a "prior month" baseline for
 *  Dashboard change badges without assuming one exists. */
export function snapshotForMonth(snapshots: Snapshot[], year: number, month0: number): Snapshot | undefined {
  const key = `${year}-${String(month0 + 1).padStart(2, '0')}`
  return snapshots.find((s) => s.month === key)
}

/**
 * Percent change from `prior` to `current`, or `null` when there is no meaningful baseline to
 * compare against: `prior` is `undefined` (no snapshot/period recorded) or `0` (a percentage
 * against a zero baseline is undefined, not 0%). Callers must render an honest "no data" state
 * for `null` — never default it to 0% or synthesize an arrow.
 */
export function percentChange(current: number, prior: number | undefined): number | null {
  if (prior === undefined || prior === 0) return null
  return ((current - prior) / prior) * 100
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

/**
 * Bas vs Tere spend over `[startISO, endISO]` inclusive (shared expenses counted for both) — this
 * half is ledger-derived and follows whatever period the caller passes (e.g. Analysis's selected
 * bucket) — plus net worth split by owned accounts/holdings. Net worth is point-in-time (current
 * balances/live prices, same as `portfolioAllocation`) and intentionally ignores the date range.
 */
export function ownerComparison(
  accounts: Account[],
  holdings: Holding[],
  txns: Transaction[],
  fx: FxToIdr,
  cryptoUsd: (coinId: string) => number | undefined,
  startISO: string,
  endISO: string
): OwnerStat[] {
  return OWNERS.map((owner) => {
    const ownerTxns = txns.filter((t) => matchesOwner(t, owner))
    const { spent } = rangeTotals(ownerTxns, startISO, endISO, fx)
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
