# Spec 1 — Ledger Foundation (double-entry)

_Approved 23 Jul 2026. Branch `feat/ledger-foundation`. First of four sub-projects
(see `PUNCHLIST.md`): this is the keystone that unblocks goals, joint expenses, and
contributions._

## Goal
Make account balances **derived from the transaction ledger** instead of stored, using
lightweight double-entry. Editing/deleting a transaction should automatically reflow every
affected balance.

## Data model changes (`app/src/data/mockData.ts`)
- `Account` gains `openingBalance: number` (balance before any recorded transaction, in the
  account's currency).
- `Transaction` gains `accountId: string` (the account it hit — by id, the source of truth) and,
  for transfers, `toAccountId: string` (destination). The existing `account` name string stays as
  a display fallback only.

## Balance derivation (`app/src/data/aggregates.ts`)
`accountBalance(account, txns): number = account.openingBalance + Σ delta(t)` over transactions,
where for account `A`:
- `expense`  → if `t.accountId === A.id`: `+= t.amount` (amount is negative)
- `income`   → if `t.accountId === A.id`: `+= t.amount` (positive)
- `transfer` → if `t.accountId === A.id`: `-= t.amount`; if `t.toAccountId === A.id`: `+= t.amount`

Credit cards need no special case (expenses push more negative; a payment is a transfer *to* the
card). Assume each leg's currency equals the account's currency for now (cross-currency transfer is
an out-of-scope edge — flag in code).

Then `cashOnHandIdr`, `debtIdr`, `netWorthIdr`, and the Accounts page use `accountBalance(...)`
instead of the stored `account.balance`.

## Transfers = one doc, two legs
A transfer stays a single document carrying both `accountId` + `toAccountId` and a positive
`amount`. Double-entry semantics without two linked docs (simpler to sync/edit/delete). Rejected
alternative: classic two-doc double-entry (overkill for a household app).

## Migration (runs once on load, in `app/src/data/db.ts`)
For existing already-seeded PouchDB data, no balance should visibly jump:
1. **Backfill `accountId`** on every transaction lacking one: match `t.account` name → `account.id`.
   For transfers, also parse the destination from the `"To {name}"` merchant string → `toAccountId`
   (best-effort). Unmatched names (e.g. legacy 'Jenius'/'Cash' from the old hardcoded picker) are
   left without an id and simply don't affect any balance (known limitation; new add-flows prevent
   future orphans).
2. **Back-calculate `openingBalance`** for each account lacking one:
   `openingBalance = storedBalance − Σ delta(existing txns for this account)`.
   → derived balance equals today's shown balance the instant we switch.
The stored `balance` field is kept but no longer read for display (derivation replaces it).

## Add/Edit flows use real DB accounts
`QuickAdd` (expense), `AddIncome`, `AddTransfer`, and `EditTransaction` replace their hardcoded
account-name lists with pickers populated from the live `account` collection, and set `accountId`
(and `toAccountId` for transfers) on the saved doc.

## What flips to derived + display
- Accounts page: each account's shown balance = `accountBalance(...)`.
- Dashboard cash/net worth, Summary assets/liabilities: already call the aggregates, which now use
  derived balances.

## Testing (Vitest)
- `accountBalance`: expense + income deltas; two-legged transfer (source down, dest up);
  credit-card expense then payment; opening-balance back-calc yields the pre-migration balance.
- Migration: name→id backfill; transfer destination parse; unmatched-name left orphaned.

## Out of scope (YAGNI)
Cross-currency transfer legs, historical balance charts, bank reconciliation, goal backing
(that's Spec 2 — but contributions are just transfers into a pocket, which this enables).
