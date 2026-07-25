# Duit — Punch-list (post-M2 build, awaiting user feedback)

_Created 23 Jul 2026 after the M2 + live-prices build merged to `main` (commit `8567235`).
Bas will test the current build and give feedback before I build the next items._

## A. Small fixes found during the build
- [ ] **Category-name mismatch: `"Subscription"` (transaction) vs `"Subscriptions"` (budget).**
  Subscription spend (e.g. Netflix Rp 186k) doesn't match its budget, so on Summary the
  "Budget adherence" total (Rp 332.8k) is less than the "Spending" tile (Rp 518.8k).
  Fix = align the names. Direction ripples into the icon map in `data/derive.ts`
  (`CATEGORY_ICON` uses `Subscription`) — recommend renaming the budget category to the
  singular `"Subscription"`, or normalising category matching in `spentByCategory`.

## B. Data-model foundation
- [x] **Double-entry ledger — DONE (Spec 1, branch `feat/ledger-foundation`).** openingBalance
  per account, transactions carry accountId (+ transfers toAccountId), balances derived
  (`accountBalance = opening + Σ deltas`). Migration back-calcs opening so nothing jumps
  (verified live: cash 170,107,143 unchanged). Add/edit flows pick real accounts. Dashboard,
  Summary, Accounts hero+credit-card, Settings show derived. 52 tests. Reviewed + fixed
  (incl. an EditTransaction one-legged-transfer bug). Spec: `docs/superpowers/specs/2026-07-23-ledger-foundation-design.md`.
- [x] **Goal `saved` derived + goal edit/delete — DONE (Spec 2, branch `feat/goals-savings`).**
  Exclusive backing (manual/pocket/portfolio); pocket→derived pocket balance, portfolio→weighted
  share, manual→stored. Goals page + Dashboard + Summary show derived saved; savings pacing from
  real income; goal edit/delete + backing picker (add & edit). Migration defaults existing goals
  to manual (no jump), concurrency-safe. 65 tests. Reviewed + fixed. Verified live (fresh seed:
  Dana Darurat/Trip Jepang = Pocket, derived correctly). Spec: `docs/superpowers/specs/2026-07-23-goals-savings-design.md`.
  RESIDUAL (minor): Goals "currently saving" figure is circular (= the 20% pot, not real
  contributions) — needs a real monthly-contribution concept to be meaningful.
- [ ] **Accounts page money-map rebuild** — the "Total money" header + Jago/Jenius/GoPay/Cash
  rows are still hardcoded M1 mock (fictional accounts not in the real 6-account seed), so they
  disagree with the derived Dashboard cash. Needs a small decision on which accounts should
  actually exist, then wire the money-map to real accounts + `accountBalance`. (Pre-existing; not
  a regression from Spec 1.)

## POST-TESTING FEEDBACK (23 Jul 2026) — to brainstorm into specs

### Decisions captured
- Double-entry ledger on the final build (above).

### Spec 3 (Entry & UI) — DONE 23 Jul, branch `feat/entry-ui`, review READY TO MERGE
Joint/shared expense (tag + shows in both filters + badge), blur-on-click hero cards, category
"More" full list, subscription cadence (monthly/annual) + subscription-from-expense, and
edit/delete for subscriptions/budgets/accounts/holdings. 76 tests. Spec:
`docs/superpowers/specs/2026-07-23-entry-ui-design.md`.
FOLLOW-UP (pre-existing, minor): Dashboard's OwnerFilter is decorative — it doesn't actually
filter the hero data or recent-transactions list. Wire it or remove it.

### New features requested (✅ = shipped in Spec 3)
- [ ] **Blur toggle per hero card** — clicking a blurred balance card on the Dashboard should
  reveal it (in addition to the global eye toggle).
- [ ] **Add-subscription from the Expense screen**, with a **billing cadence** (monthly / annual).
  Subscription model currently only has `renewsInDays` — needs a cadence field.
- [ ] **Bug: "More" in the category picker (add-expense) does nothing** — wire it (custom
  category? full category list?).
- [ ] **AI receipt/screenshot ingestion (Gemini free, 0 cost).** Send a **receipt photo** or an
  **in-app transaction screenshot** (single/last-visible transactions) — **NOT** full bank
  statements / rekening koran PDFs (decided 23 Jul: too sensitive for the free tier). AI extracts
  fields, **asks for confirmation**, shows **options to pick when unsure**, user can **direct the
  AI** in the message. Dedupe against existing transactions. Privacy: only per-transaction images
  leave the LAN, with point-of-use disclosure.
- [ ] **Goals ↔ savings model** (23 Jul): a goal can have **multiple backing sources**, tracked as
  **two separate accountings**: (1) a **cash side** — an explicitly-designated pocket the user
  created for the goal; and (2) a **portfolio side** — otherwise it counts against the overall
  long-term portfolio target. `saved` = cash pocket value + portfolio-side value. Weight % = how
  fast to contribute (pacing), separate from where the money sits (backing). DECIDED 23 Jul:
  portfolio side = **weighted share** (goal weight ÷ total weight × total portfolio value), no
  per-holding earmarking. So `saved` = designated pocket balance + weighted portfolio share.
- [ ] **Edit/adjust goals** — no goal edit/delete UI exists (only transactions have it). Generalize
  edit/delete to goals (and likely budgets, subscriptions, accounts, holdings).
- [ ] **Joint expense type** — expenses shared by both Bas + Tere (note: the "Joint" *owner* was
  removed earlier; this is a shared-*expense* concept — needs split semantics: 50/50? who paid?
  how it shows in each owner filter).

### Direct questions answered (see chat)
- Rebalance/reprioritization + all AI: **Gemini free tier ONLY** (decided 23 Jul — must stay Rp 0).
  No paid Claude. Provider-agnostic layer still fine, but only the free provider is wired.
- **Privacy: RESOLVED** — no full statements; only receipt/single-transaction images go to Gemini.

### POST-SPEC-3 FEEDBACK (23 Jul) — Spec 4 candidates
- [x] **Owner filter now changes amounts** — DONE (branch `feat/owner-filter-categories`, merged).
  Dashboard hero/spending/at-risk/recent-txns recompute per owner; verified (Tere → net worth 13.45M,
  cash 0). Note: Summary/other screens' owner views not in scope of that fix.
- [x] **Unified budget ↔ expense categories** — DONE (merged). Shared `data/categories.ts` list used
  by expense picker + budget screens; `canonicalCategory` + migration fix the Subscription drift.
  Verified: Summary budget-adherence now = spending (Rp 518,800). 90 tests.
- [x] **Card analysis + better analysis dashboard + desktop web view — DONE** (branch
  `feat/analysis-desktop`, review READY TO MERGE). New `/analysis` screen (spending trends +
  categories, budget performance, portfolio allocation+growth, Bas vs Tere) with hand-rolled SVG
  charts; hero card top-right icons deep-link into it; **monthly snapshots** recorded so net-worth
  trends accumulate; **desktop multi-column layout** (all 4 cards + panels at once on `lg+`). 109
  tests. Spec: `docs/superpowers/specs/2026-07-23-analysis-desktop-design.md`.
  POLISH follow-ups (minor, from review): (a) analysis card anchors are loosely mapped — net-worth
  icon lands on Bas-vs-Tere, cash on Spending; tighten. (b) LineChart collapses same month across
  different years once >12 months of snapshots exist — key x by YYYY-MM. (c) net-worth-trend chart
  isn't owner-filtered (snapshots are global).

### "What else worth discussing" (surfaced)
- Recurring auto-entries (salary, rent) beyond subscriptions.
- Custom/managed categories (the "More" bug hints categories are hardcoded).
- Split one transaction across multiple categories.
- AI import reconciliation/dedupe against existing entries.
- Reminders/notifications (bills, renewals, goal pace).
- Generalized edit/delete across all entity types.

## C. Buildable next (no credentials needed)
- [ ] **Manual price/FX override UI** — gold, stocks, reksadana have no free feed; let the user
  set/override prices + FX manually, with staleness reminders. (Crypto + FX already auto.)
- [ ] **Map more crypto coins** — only `btc → bitcoin` is wired in `CRYPTO_IDS` (prices.ts).
- [ ] **Component tests + polish** — logic is unit-tested (36 tests); pages are only smoke-tested.
  Reports + EditTransaction screens could use UX polish.

## D. Blocked on credentials / hardware
- [ ] **AI (Gemini)** — needs an API key. Decide: proxy through the hub (PRD default, key on hub
  only) vs direct-from-phone; and which feature first (receipt OCR vs chat).
- [ ] **Telegram bot** — needs a bot token + the two chat IDs; runs on the PC.
- [ ] **Real deployment** — run `SETUP.md` on the actual PC + phones (mkcert cert, iOS/Android
  trust, firewall, run-on-login). Then repoint `server/.env` `DATA_DIR` to the external drive.

## E. Minor (logged from review)
- [ ] `data/prices.ts` `readCache` validates only `typeof === object`, not that `fxToIdr`/
  `cryptoUsd` fields exist — a corrupted cache entry could yield undefined fields. Low impact.

## Not doing unless asked
- Push `main` to GitHub (currently local-only; 15 commits ahead of `origin/main`).
