import { ShoppingCart, Coffee, Car, Zap, Home, Heart, Repeat, TrendingUp, Wallet, MoreHorizontal } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Transaction, Subscription } from './mockData'
import { getFxToIdr, type FxToIdr } from './prices'
import type { CurrencyCode } from './currency'
import { canonicalCategory } from './categories'

export function toIdr(amount: number, currency: string, fx: FxToIdr = getFxToIdr()): number {
  return amount * (fx[currency as CurrencyCode] ?? 1)
}

/**
 * A subscription's monthly-equivalent (run-rate) cost in IDR: the full amount for `monthly`
 * cadence, the amount divided by 3 for `quarterly`, or divided by 12 for `annual`. This is the
 * "average per month" number — distinct from the calendar-month cash-out total a renewal
 * actually produces in its billing month (see recurring.monthRollup / I5). Use this anywhere a
 * "monthly total" is computed over subscriptions instead of summing raw amounts (see E4 spec).
 */
export function subscriptionMonthlyIdr(
  sub: Pick<Subscription, 'amount' | 'currency' | 'cadence'>,
  fx: FxToIdr = getFxToIdr()
): number {
  const idr = toIdr(sub.amount, sub.currency, fx)
  if (sub.cadence === 'annual') return idr / 12
  if (sub.cadence === 'quarterly') return idr / 3
  return idr
}

export function inMonth(dateISO: string, year: number, month0: number): boolean {
  const d = new Date(dateISO)
  return d.getFullYear() === year && d.getMonth() === month0
}

export function monthTotals(txns: Transaction[], year: number, month0: number, fx: FxToIdr = getFxToIdr()) {
  let spent = 0
  let income = 0
  for (const t of txns) {
    if (!inMonth(t.date, year, month0)) continue
    const idr = toIdr(t.amount, t.currency, fx)
    if (t.type === 'income') income += Math.max(0, idr)
    else if (t.type === 'expense') spent += Math.abs(idr)
  }
  return { spent, income }
}

/**
 * Sum of expense transactions per category name for a given month, keyed by canonical category
 * name — a legacy-named transaction (e.g. "Subscription") is counted under its canonical budget
 * category ("Subscriptions") so spend totals don't undercount from name drift.
 */
export function spentByCategory(txns: Transaction[], year: number, month0: number, fx: FxToIdr = getFxToIdr()): Record<string, number> {
  const out: Record<string, number> = {}
  for (const t of txns) {
    if (t.type !== 'expense' || !inMonth(t.date, year, month0)) continue
    const category = canonicalCategory(t.category)
    out[category] = (out[category] ?? 0) + Math.abs(toIdr(t.amount, t.currency, fx))
  }
  return out
}

const CATEGORY_ICON: Record<string, LucideIcon> = {
  Groceries: ShoppingCart,
  Dining: Coffee,
  Transport: Car,
  Utilities: Zap,
  Household: Home,
  Health: Heart,
  Subscriptions: Repeat,
  Income: TrendingUp,
}

/** Resolves a category's icon, falling back through `canonicalCategory` for legacy-named categories. */
export function iconForCategory(category: string): LucideIcon {
  return CATEGORY_ICON[category] ?? CATEGORY_ICON[canonicalCategory(category)] ?? Wallet
}

/**
 * Owner-filter membership test used everywhere transactions are shown for an active
 * profile/owner filter. `filter === 'All'` matches everything; otherwise a transaction
 * matches when its `owner` is the filtered person OR it's tagged `shared` (joint expenses
 * are paid from one account but should show up under both people — see E1 spec).
 */
export function matchesOwner(t: { owner: string; shared?: boolean }, filter: string): boolean {
  if (filter === 'All') return true
  return t.owner === filter || t.shared === true
}

export const fallbackIcon = MoreHorizontal
