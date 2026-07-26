/**
 * Pure filtering/search/sort/paginate/export logic for the desktop transactions power-table
 * (D3 — see `.superpowers/sdd/task-1-brief.md`). The component (`pages/Transactions.tsx`) stays
 * presentational and composes these functions; everything here is unit-tested.
 */
import type { Transaction } from './mockData'
import type { FxToIdr } from './prices'
import { toIdr, matchesOwner, inMonth } from './derive'
import { canonicalCategory } from './categories'

export type TypeFilterValue = 'All' | Transaction['type']
export type OwnerFilterValue = 'All' | 'Bas' | 'Tere'

export interface DateRangeFilter {
  /** Inclusive, 'YYYY-MM-DD'. */
  from: string
  /** Inclusive, 'YYYY-MM-DD'. */
  to: string
}

export interface TransactionsTableFilters {
  year: number
  month0: number
  type: TypeFilterValue
  /** 'All' or a canonical category name from `data/categories.ts`. */
  category: string
  /** 'All' or an account id. */
  accountId: string
  owner: OwnerFilterValue
  sharedOnly: boolean
  search: string
  /**
   * When set, supersedes `year`/`month0` — an explicit inclusive date range (e.g. from an
   * Analysis deep-dive's "See N txns", which computed its count over a specific bucket period,
   * not necessarily the current calendar month).
   */
  dateRange?: DateRangeFilter | null
}

export const PAGE_SIZE = 25

/**
 * Absolute value of `n` rendered as a plain digit string (no separators/sign/decimal point).
 * Whole-number amounts (all 0-decimal currencies, and whole units of 2-decimal currencies)
 * render as their integer digits unchanged. Amounts with a fractional part (e.g. cents on a
 * 2-decimal currency like USD/SGD/CNY) keep those digits too, so a search like "40" can still
 * match a $12.40 row.
 */
function digitsOf(n: number): string {
  const abs = Math.abs(n)
  if (Number.isInteger(abs)) return abs.toString()
  return abs.toFixed(2).replace('.', '')
}

/**
 * Live search across merchant, note, category, account, and amount. A query that contains
 * digits also matches when those digits are a substring of the transaction's unformatted
 * absolute amount (e.g. "1875" matches an amount of -187,500).
 */
export function matchesSearch(t: Transaction, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true

  const haystack = [t.merchant, t.note ?? '', t.category, t.account].join(' ').toLowerCase()
  if (haystack.includes(q)) return true

  const digitsQuery = q.replace(/\D/g, '')
  if (digitsQuery && digitsOf(t.amount).includes(digitsQuery)) return true

  return false
}

export function matchesType(t: Transaction, type: TypeFilterValue): boolean {
  return type === 'All' || t.type === type
}

export function matchesCategory(t: Transaction, category: string): boolean {
  return category === 'All' || canonicalCategory(t.category) === category
}

export function matchesAccount(t: Transaction, accountId: string): boolean {
  return accountId === 'All' || t.accountId === accountId
}

/** Reuses the app-wide owner membership rule (a shared transaction matches every owner). */
export function matchesOwnerFilter(t: Transaction, owner: OwnerFilterValue): boolean {
  return matchesOwner(t, owner)
}

export function matchesShared(t: Transaction, sharedOnly: boolean): boolean {
  return !sharedOnly || t.shared === true
}

export function matchesMonth(t: Transaction, year: number, month0: number): boolean {
  return inMonth(t.date, year, month0)
}

/** Inclusive plain-date-string comparison against `[from, to]` — mirrors the bucket ranges emitted by `data/analysis.ts`'s `spendingBuckets`. */
export function matchesDateRange(t: Transaction, from: string, to: string): boolean {
  const day = t.date.slice(0, 10)
  return day >= from && day <= to
}

/** Applies every composable filter, then sorts the result by date descending (newest first). An explicit `dateRange` supersedes `year`/`month0`. */
export function applyTransactionFilters(txns: Transaction[], filters: TransactionsTableFilters): Transaction[] {
  const filtered = txns.filter(
    (t) =>
      (filters.dateRange
        ? matchesDateRange(t, filters.dateRange.from, filters.dateRange.to)
        : matchesMonth(t, filters.year, filters.month0)) &&
      matchesType(t, filters.type) &&
      matchesCategory(t, filters.category) &&
      matchesAccount(t, filters.accountId) &&
      matchesOwnerFilter(t, filters.owner) &&
      matchesShared(t, filters.sharedOnly) &&
      matchesSearch(t, filters.search),
  )
  return filtered.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}

/** Signed total of the given rows, converted to IDR. */
export function filteredSum(txns: Transaction[], fx: FxToIdr): number {
  return txns.reduce((sum, t) => sum + toIdr(t.amount, t.currency, fx), 0)
}

export interface PaginatedResult<T> {
  rows: T[]
  page: number
  pageCount: number
  total: number
  /** 1-based index of the first row on this page (0 when there are no rows). */
  startIndex: number
  /** 1-based index of the last row on this page (0 when there are no rows). */
  endIndex: number
}

/** Slices `rows` into a page, clamping `page` into `[1, pageCount]`. */
export function paginate<T>(rows: T[], page: number, pageSize: number = PAGE_SIZE): PaginatedResult<T> {
  const total = rows.length
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const clampedPage = Math.min(Math.max(1, page), pageCount)
  const start = (clampedPage - 1) * pageSize
  const pageRows = rows.slice(start, start + pageSize)
  return {
    rows: pageRows,
    page: clampedPage,
    pageCount,
    total,
    startIndex: total === 0 ? 0 : start + 1,
    endIndex: start + pageRows.length,
  }
}

export interface MonthOption {
  year: number
  month0: number
}

/** Human label for a year/month0 pair, e.g. "July 2026" — the single month-label formatter shared
 *  by every month switcher (Transactions, Budgets) so the displayed label and the underlying
 *  year/month0 driving the numbers can never drift apart. */
export function monthYearLabel(year: number, month0: number): string {
  return new Date(year, month0, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

/** Distinct year/month pairs present in `txns`, most recent first — drives the month selector's options. */
export function distinctMonths(txns: Transaction[]): MonthOption[] {
  const seen = new Map<string, MonthOption>()
  for (const t of txns) {
    const d = new Date(t.date)
    const year = d.getFullYear()
    const month0 = d.getMonth()
    const key = `${year}-${month0}`
    if (!seen.has(key)) seen.set(key, { year, month0 })
  }
  return [...seen.values()].sort((a, b) => (a.year !== b.year ? b.year - a.year : b.month0 - a.month0))
}

/** Total transactions matching the owner filter, independent of month/type/category/etc. */
export function countForOwner(txns: Transaction[], owner: OwnerFilterValue): number {
  return txns.filter((t) => matchesOwner(t, owner)).length
}

/** Transactions matching the owner filter that also fall within the given month. */
export function countForOwnerInMonth(txns: Transaction[], owner: OwnerFilterValue, year: number, month0: number): number {
  return txns.filter((t) => matchesOwner(t, owner) && inMonth(t.date, year, month0)).length
}

/** Transactions matching the owner filter that also fall within the given inclusive date range. */
export function countForOwnerInDateRange(txns: Transaction[], owner: OwnerFilterValue, from: string, to: string): number {
  return txns.filter((t) => matchesOwner(t, owner) && matchesDateRange(t, from, to)).length
}

export type OwnerChip = 'B' | 'T' | 'B+T'

/** Owner-column chip label per the frame's model: shared always shows B+T, else the owner's initial. */
export function ownerChipLabel(t: Pick<Transaction, 'owner' | 'shared'>): OwnerChip {
  if (t.shared) return 'B+T'
  return t.owner === 'Tere' ? 'T' : 'B'
}

export type SelectionState = 'none' | 'some' | 'all'

/** Header-checkbox state for the currently visible (filtered, current-page) row ids. */
export function selectionState(visibleIds: string[], selectedIds: Set<string>): SelectionState {
  if (visibleIds.length === 0) return 'none'
  const selectedCount = visibleIds.filter((id) => selectedIds.has(id)).length
  if (selectedCount === 0) return 'none'
  return selectedCount === visibleIds.length ? 'all' : 'some'
}

export const CSV_HEADERS = ['Date', 'Merchant', 'Note', 'Category', 'Account', 'Owner', 'Shared', 'Source', 'Currency', 'Amount']

function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

function transactionToCsvRow(t: Transaction): string[] {
  return [
    t.date,
    t.merchant,
    t.note ?? '',
    t.category,
    t.account,
    t.owner,
    t.shared ? 'Yes' : 'No',
    t.source,
    t.currency,
    String(t.amount),
  ]
}

/** Renders `txns` as CSV text (header + one row per transaction), CRLF-joined. Raw/unformatted amounts. */
export function transactionsToCsv(txns: Transaction[]): string {
  const lines = [CSV_HEADERS, ...txns.map(transactionToCsvRow)]
  return lines.map((row) => row.map(csvField).join(',')).join('\r\n')
}
