# Spec — Analysis & Desktop

_Approved 23 Jul 2026. Branch `feat/analysis-desktop`. Covers punch-list items: card analysis,
better analysis dashboard, desktop web view. Decisions: **add monthly snapshots**; all four
analysis views in scope._

## Goal
A richer **Analysis** screen (real charts), reachable from each hero card's top-right icon, plus a
**desktop multi-column** layout that uses the wide screen. Introduce **monthly snapshots** so
net-worth/portfolio trends accumulate over time.

## A1 — Monthly snapshots (data foundation)
- New docType `snapshot`: `{ id: 'YYYY-MM', month: 'YYYY-MM', dateISO, netWorthIdr, cashIdr,
  portfolioIdr, debtIdr, recordedAt }`.
- `recordCurrentMonthSnapshot(accounts, holdings, txns, fx, cryptoUsd)` computes the current month's
  values (via existing aggregates) and **upserts** the doc keyed by the current `YYYY-MM` (so the
  current month updates as data changes; past months stay frozen). Idempotent per month.
- Call it on app load once collections + prices are ready (a small effect; e.g. in a `useSnapshots`
  hook or after migrations when data is present). Never blocks the UI.
- Helpers in `db.ts`: `putSnapshot`, `listSnapshots`. Pure compute unit-tested.

## A2 — Analysis data layer (`src/data/analysis.ts`, pure + tested)
- **Spending trend**: per-month `{month, spent, income, net}` for the last N months from the ledger
  (reuse `monthTotals`). Owner-aware (accepts pre-filtered txns).
- **Category breakdown**: this month by canonical category (reuse `spentByCategory`), share %.
- **Budget performance**: per category spent (derived) vs budget, % used, over/under.
- **Portfolio**: allocation by `assetClass` (share of total IDR value) + gain %; net-worth/portfolio
  trend from `listSnapshots`.
- **Bas vs Tere**: spending this month + net-worth split per owner (reuse owner-filtering +
  aggregates).

## A3 — SVG chart components (`src/components/charts/`, hand-rolled, no library)
Reusable, theme-token-styled: `LineChart` (trend), `BarChart` (monthly income/spend), `DonutChart`
(allocation/breakdown), `MiniBars`. Responsive (viewBox), accessible labels. Match the existing
sparkline/ring aesthetic.

## A4 — Analysis screen (`/analysis`)
Assembles the four sections (spending trends & categories, budget performance, portfolio & growth,
Bas vs Tere) using A2 + A3. Owner filter respected. Route registered; linked from More + the cards.

## A5 — Card analysis entry (#3)
Each Dashboard hero card gets a working top-right icon → navigates to `/analysis` anchored/scrolled
to that card's section (`/analysis#networth|cash|portfolio|debt`).

## A6 — Desktop layout (#7)
On wide viewports (`lg+`), replace the mobile hero *carousel* with a **multi-column grid**: all hero
cards + spending + budgets + goals + portfolio visible at once; Analysis uses the width for larger,
side-by-side charts. Extend the existing `DesktopDashboard`. Responsive — same URLs, no separate app.

## Testing
- A1: current-month compute + idempotent upsert (same month overwrites, past months untouched).
- A2: each aggregation with concrete fixtures (trend, breakdown %, budget %, allocation shares,
  owner split).
- A3/A4/A6: tsc/build + browser smoke (charts render, desktop reflow).

## Out of scope
Backfilling historical snapshots (starts now, fills forward); custom date ranges; CSV export.
