import { ShoppingCart, Coffee, Car, Zap, Home, Heart, Repeat, TrendingUp, Wallet, MoreHorizontal } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Transaction } from './mockData'
import { getFxToIdr, type FxToIdr } from './prices'
import type { CurrencyCode } from './currency'

export function toIdr(amount: number, currency: string, fx: FxToIdr = getFxToIdr()): number {
  return amount * (fx[currency as CurrencyCode] ?? 1)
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

/** Sum of expense transactions per category name for a given month. */
export function spentByCategory(txns: Transaction[], year: number, month0: number, fx: FxToIdr = getFxToIdr()): Record<string, number> {
  const out: Record<string, number> = {}
  for (const t of txns) {
    if (t.type !== 'expense' || !inMonth(t.date, year, month0)) continue
    out[t.category] = (out[t.category] ?? 0) + Math.abs(toIdr(t.amount, t.currency, fx))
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
  Subscription: Repeat,
  Income: TrendingUp,
}

export function iconForCategory(category: string): LucideIcon {
  return CATEGORY_ICON[category] ?? Wallet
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
