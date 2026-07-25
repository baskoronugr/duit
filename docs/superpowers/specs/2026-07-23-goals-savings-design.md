# Spec 2 — Goals & Savings

_Approved 23 Jul 2026 (exclusive-backing model). Branch `feat/goals-savings`. Second of four
sub-projects (see `PUNCHLIST.md`). Builds on the ledger foundation (Spec 1)._

## Goal
Make goal progress (`saved`) real and give goals an edit/delete UI plus savings pacing.

## Backing model — EXCLUSIVE
Each goal has exactly one backing kind (`Goal.backing: 'manual' | 'pocket' | 'portfolio'`):
- **`pocket`** — goal has a `pocketAccountId`; `saved` = that pocket account's **derived** balance
  (`accountBalance(pocket, txns)`), converted to the goal's currency via `fx`.
- **`portfolio`** — `saved` = the goal's **weighted share** of the total portfolio value:
  `goal.weight ÷ Σ(weights of portfolio-backed goals) × portfolioTotals.currentValueIdr`.
  Only `portfolio` goals are in that denominator (no double-count).
- **`manual`** — `saved` stays a stored, user-editable number (the existing `Goal.saved`).

A goal is never both cash- and portfolio-backed (user decision, 23 Jul).

## Types (`app/src/data/mockData.ts`)
- `Goal` gains `backing: 'manual' | 'pocket' | 'portfolio'` and `pocketAccountId?: string`.
- Seed goals get sensible backings (Trip Jepang → `pocket` jago-trip; Dana Darurat → `pocket`
  bca-emergency; others → `manual` or `portfolio` as fits) — but keep `saved` values so nothing
  jumps for manual ones.

## Derivation (`app/src/data/aggregates.ts`)
- `export function goalSaved(goal, goals, accounts, txns, portfolioValueIdr, fx): number` —
  manual → `goal.saved`; pocket → `toIdr(accountBalance(pocket, txns), pocket.currency, fx)`
  (0 if the pocket id doesn't resolve); portfolio → weighted share as above (0 if no portfolio
  goals / zero weight — guard divide-by-zero).
- `export function savingsPlan(goals, incomeIdr, rate=20): { goalId; monthlyTarget }[]` —
  each goal's monthly target = `goal.weight ÷ Σ(all goal weights) × (incomeIdr × rate/100)`.
  Replaces the mock `savingsSuggestion`.

## Migration (`app/src/data/db.ts`, extend the existing `migrateLedger` or add `migrateGoals`)
Existing goals lacking `backing` default to **`manual`** (keep current `saved`) → no visible change
until the user assigns a pocket/portfolio backing. Idempotent, same pattern as the ledger migration.

## UI
- **Goals page** (`Goals.tsx`): each goal card shows the derived `saved` (via `goalSaved`) and a
  backing badge (Pocket / Portfolio / Manual). The savings-suggestion block uses `savingsPlan` +
  real income instead of the `savingsSuggestion` constant.
- **Edit/delete goal**: tap a goal → `/goals/:id/edit` (reuse the AddGoal form fields) with
  name, target, weight, owner, and a **backing picker** (manual / pocket+account / portfolio); for
  `manual`, allow editing `saved`. Delete with confirm. Register the route.
- **AddGoal**: add the same backing picker so new goals set it.

## Testing (Vitest)
- `goalSaved`: manual returns stored; pocket returns derived pocket balance (with FX); portfolio
  returns correct weighted share; divide-by-zero guarded (no portfolio goals).
- `savingsPlan`: split by weight sums to `incomeIdr × rate/100`.
- Migration: goals without `backing` become `manual`, idempotent.

## Out of scope (YAGNI)
Auto-moving money into goals, goal-specific holdings earmarking (portfolio is a weighted share, not
tagged assets), multi-currency goals beyond simple FX conversion, reminders.
