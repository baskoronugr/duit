/**
 * Pure helpers for constructing a same-account-currency transfer (see `pages/add/AddTransfer.tsx`).
 *
 * `txnDelta` (aggregates.ts) applies a transfer's raw `amount` to both legs' balances without any
 * FX conversion — it assumes the transaction's currency equals both accounts' currency. Letting a
 * transfer pair accounts of different currencies (e.g. an IDR account to a USD account) would
 * silently corrupt the destination balance by the FX multiple. These helpers make that pairing
 * unconstructible: the only valid "to" accounts for a given "from" account are ones sharing its
 * currency, and `canTransfer` is the single source of truth both the UI and callers use to decide
 * whether a from/to pair is safe to save.
 */
import type { Account } from './mockData'

/** Accounts eligible as the "to" side of a transfer out of `fromAccount` — same currency, excluding itself. */
export function transferToOptions(accounts: Account[], fromAccount: Account | undefined): Account[] {
  if (!fromAccount) return []
  return accounts.filter((a) => a.currency === fromAccount.currency && a.id !== fromAccount.id)
}

/** True only for a distinct, same-currency account pair — the sole condition under which a transfer's balance math (`txnDelta`) stays correct. */
export function canTransfer(from: Account | undefined, to: Account | undefined): boolean {
  return !!from && !!to && from.id !== to.id && from.currency === to.currency
}
