/**
 * Single source of truth for expense/budget categories. Both the expense-add category picker
 * (QuickAdd) and budget category selection (AddBudget/EditBudget) read from `CATEGORIES` so the
 * two lists can never drift apart again.
 *
 * `CATEGORY_ALIASES` covers legacy category names that were saved on transactions before the
 * lists were unified (e.g. a singular "Subscription" saved by an older build). `canonicalCategory`
 * resolves any name — legacy or current — to its canonical `CATEGORIES` entry name, so spend
 * matching (see derive.spentByCategory) stays correct even for old data.
 */

export interface Category {
  name: string
  /** Icon key, matching the keys used by the app's local icon maps (Budgets, QuickAdd, SuggestBudgets). */
  icon: string
  color: string
}

export const CATEGORIES: Category[] = [
  { name: 'Groceries', icon: 'shopping-cart', color: '#2DD4BF' },
  { name: 'Dining', icon: 'utensils', color: '#60A5FA' },
  { name: 'Transport', icon: 'car', color: '#F472B6' },
  { name: 'Subscriptions', icon: 'repeat', color: '#FB923C' },
  { name: 'Household', icon: 'home', color: '#3A3A44' },
  { name: 'Health', icon: 'heart-pulse', color: '#34D399' },
  { name: 'Other', icon: 'more-horizontal', color: '#8E8E99' },
]

/** Legacy/drifted category name -> canonical `CATEGORIES` name. */
export const CATEGORY_ALIASES: Record<string, string> = {
  Subscription: 'Subscriptions',
  // ReceiptScan/AddSubscription/EditTransaction each shipped their own category list before this
  // module existed; these three names were written to real transactions and must keep resolving
  // to a canonical envelope instead of going permanently invisible to budget spend (see I2).
  Home: 'Household',
  Utilities: 'Household',
  Fun: 'Other',
}

/** Resolves a (possibly legacy) category name to its canonical `CATEGORIES` name. Unknown names pass through unchanged. */
export function canonicalCategory(name: string): string {
  return CATEGORY_ALIASES[name] ?? name
}

/** Looks up a `CATEGORIES` entry by name, resolving legacy aliases first. */
export function categoryByName(name: string): Category | undefined {
  const canonical = canonicalCategory(name)
  return CATEGORIES.find((c) => c.name === canonical)
}
