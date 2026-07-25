# Duit — Desktop Web Design Brief (Richer Web Experience)

**For:** Claude design sessions building the **PC / desktop web** experience.
**Companion to:** `DESIGN_BRIEF.md` (the base brand + mobile-first look — still authoritative for
visual language) and `PRD.md` v3.0 (what the app does). This brief adds *how the desktop web
should be richer than a stretched phone*. Where visual language conflicts, `DESIGN_BRIEF.md` wins;
this doc governs **desktop layout, density, and the extra surfaces the big screen unlocks**.

Duit is a private, local-first, two-person (Bas + Tere) household finance app. The desktop is where
money is **understood** — the weekend-review command center — not just logged.

---

## 1. What leading web finance apps show (research → what we steal)

Studied the current web-based finance apps and their dashboards:

- **Monarch Money** — customizable **drag-and-drop widget** dashboard (net worth, recent txns,
  investment performance…); a **Cash Flow** page (income / spend / net / **savings rate**) with a
  **Sankey diagram** on web mapping where income flowed; **Trends** as grouped/stacked bar charts
  over daily→yearly ranges; **net worth over time** (assets vs liabilities); forward-looking cash
  flow projections; weekly spending recaps; **shared dashboards built for couples**.
- **Copilot Money** — spending + budgets + investments + net worth in one beautiful place; AI
  monthly spending summaries; auto-categorization; "beautifully organized" as the whole pitch.
- **YNAB** — zero-based budgeting: **give every dollar a job**; progress toward goals.
- **Empower (Personal Dashboard)** — net-worth-first, portfolio analysis, retirement/projection.
- **Common design wisdom** — a finance dashboard has **four core surfaces**: net-worth KPIs,
  cash-flow (income vs expense), a transactions/accounts feed, and budgets/goals. **Net worth and
  cash flow are the two hero numbers.** Cash-flow views should emphasize **movement and timing**
  (Sankey / waterfall / trend lines), not static balances. Desktop is a **"rich, detailed canvas
  for a weekend financial review."** Let users rename categories, add emojis, drag-drop widgets.

**What Duit already has that maps onto this** (so we build on real data, not mock): double-entry
ledger + derived balances, live FX + crypto prices, weighted budgets & goals with backing, monthly
**snapshots** (net-worth trend), owner tagging (Bas/Tere/shared), subscriptions with cadence, and a
pure **analysis data layer** (`data/analysis.ts`). The richer web is mostly *presentation* of data
we now compute — plus a few new lenses (Sankey, calendar, power-table).

Sources: Monarch (thecollegeinvestor, monarchmoney.com, help.monarch.com), Copilot (copilot.money),
YNAB/Empower comparisons (onlinetoolguides, alternativeto), dashboard-design guidance (eleken,
econumo, gluestack).

---

## 2. Desktop philosophy

1. **Command center, not a stretched phone.** Below `lg` = the phone app, untouched. At `lg+`,
   reflow into a **multi-column control room** where the whole financial picture is visible at once
   for a 5-minute weekly review — no swiping through a carousel to find a number.
2. **Two hero numbers, always: Net worth + Cash flow.** Everything else supports these.
3. **Density with calm.** More on screen, but the brand restraint holds — neutral dark surfaces
   carry it, accents (violet/yellow) stay deliberate, semantic green/red/amber stay strict. Never
   let richness become clutter or a "trading terminal."
4. **Desktop-only affordances are fair game.** Hover states, tooltips on charts, right-click/context
   menus, keyboard shortcuts, multi-select + bulk actions, resizable/drag widgets, side panels that
   open without leaving the page. The phone can't do these; the desktop should.
5. **Couple-first.** The desktop is where Bas + Tere sit together. Bas-vs-Tere comparison and
   who-paid-what/shared framing should be first-class here, not buried.
6. **Local-first honesty.** No fake data, no "connect your bank" theater. Trends that need history
   (net worth over time) fill in from snapshots and say so gracefully until they're rich.

---

## 3. Layout system

- **Responsive grid.** Content max-width ~1200–1440px, centered, generous gutters. A **12-column
  grid**; widgets span 3/4/6/12. Mobile card list → desktop **masonry/grid of the same cards**,
  reordered by importance for a wide reading pattern (F-shape: hero + net-worth trend top-left).
- **Persistent left rail nav** on desktop (replacing the floating pill bottom nav): Home / Accounts
  / Transactions / Budgets / Goals / Investments / **Analysis** / Reports / Settings, with the
  global **owner filter** (All · Bas · Tere) and the profile switch pinned at top. The `+` Quick Add
  becomes a prominent rail button and a global `⌘/Ctrl-K`-style quick-add.
- **Zones on the Overview (home):**
  1. **Top band** — the four hero KPIs as a *row* (Net worth, Cash on hand, Portfolio, Owed), each
     with its sparkline/delta, all visible at once (no carousel). Net worth is largest.
  2. **Net worth over time** (wide) — the snapshot trend as the anchor chart, assets vs liabilities.
  3. **Cash flow this month** — income vs spend vs net + **savings rate**, with the **Sankey**.
  4. **Right column** — upcoming (renewals/bills/paydays) calendar peek, goals progress, at-risk
     budgets, portfolio movers.
  5. **Recent transactions** as a compact table with a "see all" into the power-table.
- **(Stretch) customizable widgets** — drag-drop reorder + show/hide, persisted locally. Ship a
  strong default first; make it rearrangeable later.

---

## 4. The richer surfaces (desktop-first)

Each is a lens on data we already compute (`data/analysis.ts`, `aggregates.ts`, snapshots) unless
noted "new".

- **Net worth over time** — big line/area of the snapshot series; toggle assets vs liabilities vs
  net; hover scrubber with the exact month; range chips (6m / 1y / all). Owner-aware later.
- **Cash flow + Sankey (new viz)** — the fan-favorite: **Income → categories → (spend vs saved)**
  flow for the selected period, plus income/spend/net and **savings rate**. Sankey is a
  desktop-only hero; on mobile it degrades to stacked bars.
- **Trends** — grouped/stacked bars of spend by category over months (daily→yearly range), the
  classic "where did it go, and is it trending up?" view.
- **Transactions power-table (new interactions)** — a real data table: sortable columns, column
  filters (month/category/account/owner/source/shared), full-text search, **multi-select +
  bulk categorize / tag / delete**, inline edit, keyboard nav, attached-receipt thumbnail on hover.
  This is what desktop is *for* — the phone list can't do bulk ops.
- **Recurring & bills calendar (new viz)** — a month calendar plotting subscription renewals (we
  have cadence + renewsInDays), recurring income/paydays, and credit-card due dates, so the couple
  sees the month's commitments at a glance. Total committed vs free cash for the month.
- **Category deep-dive** — click any category → its month-by-month trend, top merchants, share of
  total, and its transactions, in a side panel (no full navigation).
- **Bas vs Tere / household** — side-by-side: each person's spending, net-worth contribution,
  goals, plus **shared/joint** expenses broken out. Who-paid, what's shared. First-class on desktop.
- **Forward projection (new)** — project month-end: expected income (recurring) − run-rate spending
  − committed subscriptions → projected net cash flow and savings-pace vs goals. Clearly labelled a
  projection, conservative.
- **Multi-currency panel** — holdings/accounts by native currency (IDR/USD/JPY/SGD/CNY) with the
  consolidated IDR figure, FX freshness, and the live crypto/FX staleness indicator.
- **Weekly/monthly recap card** — a plain-language summary ("You spent Rp X, 8% less than last
  month; Dining was your biggest category; 2 goals on track"). Rule-based now; AI-upgradeable later
  (Gemini) without redesign.

---

## 5. Visual language for desktop (extends `DESIGN_BRIEF.md`)

- **Brand holds.** Near-black `#0B0B0D` canvas, layered dark surfaces (`#17171B`), violet gradient
  `#B44CF6→#7C3AED` + warm yellow `#F6CE45` as deliberate accents, strict semantics (green
  `#34D399` gain, red `#F87171` loss, amber `#F59E0B` warning). **Both light and dark**, WCAG AA.
- **Charts are hand-rolled SVG** (already established: `components/charts/`). Keep them minimal and
  premium: thin axes in `--text-3`, category color from the shared `data/categories.ts` palette,
  tabular-nums everywhere, subtle gridlines, no chart-junk. Add **hover tooltips + scrubbers** on
  desktop (a phone can't hover — this is a desktop richness lever).
- **Typography scale up for desktop** — a larger display size for the net-worth hero; a clear
  step scale (display / title / body / label). Keep Sora, keep tabular figures for all amounts.
- **Space & rhythm** — larger radii and generous padding survive; use an 8px spacing system; align
  everything to the 12-col grid. White space is a feature, not wasted room.
- **Motion** — quiet and functional (150–250ms ease): chart draw-in on load, panel slide-ins,
  hover elevation on cards. No confetti, no mascots, no fake urgency (per brand).
- **The card metaphor** stays for accounts (real-looking stacked cards), even on desktop, as the
  app's signature — but analytical surfaces (tables, Sankey, trends) are flat, clean data views.

---

## 6. Interaction patterns unlocked by desktop

- **Hover**: chart tooltips, row highlight, reveal secondary actions, mini-previews.
- **Side panels / drawers**: open a transaction, account, category, or goal detail *beside* the
  content instead of navigating away — keeps context for a review session.
- **Bulk + keyboard**: multi-select transactions; `⌘/Ctrl-K` quick add/search; arrow-key table nav.
- **Drag**: (stretch) reorder dashboard widgets; drag a transaction to recategorize.
- **Two-pane review**: list on the left, detail on the right — the weekend-review ergonomic.

---

## 7. What to avoid

- Don't just **stretch the phone** to full width (single column, huge blank sides).
- Don't turn it into a **Bloomberg terminal** — density must stay calm and legible; restraint wins.
- Don't **invent history** — net-worth-over-time is honest about sparse snapshots; no fabricated
  trend lines.
- Don't let **brand accents read as semantic** (violet is not "good", yellow is not "warning").
- Don't add features that **need bank aggregation or cloud** — Duit is local-first; every desktop
  surface must work from the local PouchDB + the two allowed outbound price/FX/AI lookups.

---

## 8. Suggested build order (richest-per-effort first)

1. **Overview command center** — the multi-column desktop home with the 4 KPIs in a row + net-worth
   trend + cash-flow summary (reflow of what exists; highest impact, lowest new work).
2. **Left-rail navigation** for desktop (replaces bottom pill at `lg+`).
3. **Cash flow + Sankey** — the standout desktop viz.
4. **Transactions power-table** — sort/filter/search/bulk (the real desktop workhorse).
5. **Recurring & bills calendar**.
6. **Category deep-dive side panel** + **Bas-vs-Tere** expansion.
7. **Forward projection** + **weekly recap card** (AI-upgradeable later).
8. **Customizable/drag widgets** (nice-to-have polish).

Each ships as its own spec → plan → build (the established workflow), verified against real local
data, light and dark, at `lg`/`xl` widths.
