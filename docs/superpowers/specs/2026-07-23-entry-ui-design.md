# Spec 3 — Entry & UI

_Approved 23 Jul 2026. Branch `feat/entry-ui`. Third of four sub-projects (see `PUNCHLIST.md`)._

A batch of entry/UI improvements. Builds on the ledger (Spec 1).

## E1 — Joint/shared expense
Model: `Transaction` gains `shared?: boolean`. A shared expense is a normal expense (debits the
payer's account — ledger unchanged); `owner` stays the payer. Decision (23 Jul): **tag as shared,
count once** — no per-person split.
- **Owner filter** (`OwnerFilter` / wherever transactions are filtered by owner): when filtered to
  Bas or Tere, include transactions where `owner === X` **OR** `shared === true`. "All" shows all.
- Add-expense flow: a **"Shared / joint"** toggle → sets `shared: true`.
- Display: a small **"Shared"** badge on shared transactions in lists.
- Migration: existing transactions default `shared` to `false` (or treat missing as false — no
  migration write needed if the filter treats `undefined` as not-shared).

## E2 — Blur-on-click hero cards
Tapping a blurred balance card on the Dashboard reveals just that card (in addition to the global
eye toggle). Local per-card reveal state; does not change the global setting.

## E3 — Category "More" fix
In the add-expense category picker, the "More" control currently does nothing. Make it expand to
show the **full category list** (all presets). No custom categories yet (larger feature — defer).

## E4 — Subscription cadence + subscription-from-expense
- `Subscription` gains `cadence: 'monthly' | 'annual'` (migration: existing → `'monthly'`).
- Any monthly-total math over subscriptions uses the monthly-equivalent (`annual / 12`).
- The **expense add flow** gets a "recurring?" toggle → choose **monthly/annual** → creates a
  Subscription doc (in addition to / instead of the one-off expense — creating the Subscription is
  enough; don't double-record). Subscriptions list shows the cadence.

## E5 — Generalized edit/delete
Edit + delete screens (same pattern as transactions/goals: tap row → `/{type}/:id/edit`, prefilled
form reusing the Add UI, upsert same id, delete with confirm) for: **subscriptions, budgets,
accounts, holdings**. Register routes; make the list rows navigate to edit.

## Testing
- E1: owner-filter includes shared under both people; not-shared excluded from the other person.
- E4: monthly-equivalent for annual subscriptions; migration defaults to monthly (idempotent).
- E5: mostly UI (tsc/build); no heavy unit tests.

## Out of scope
Custom categories, recurring auto-generation of expenses from subscriptions, splitting a single
transaction across categories, per-person joint split (explicitly rejected — tag-and-count-once).
