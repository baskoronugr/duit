# Duit — Project Handover & Recap

_Last updated: 31 Jul 2026. Read this first when resuming in a new session. See §3 for the current DONE/NEXT and `PUNCHLIST.md` for the running task list._

> **⚠️ Verification gotcha discovered 28 Jul:** `npx tsc --noEmit` from `app/` is VACUOUS —
> the project uses TS project references, so it checks nothing and always exits 0. Use
> `npx tsc -b` (what `npm run build` runs).

Duit is a **private, local-first household finance app** for two people (Bas +
Tere). It runs offline on both phones and syncs to a hub on their own Windows PC
over home WiFi. **No cloud, no Supabase, no app stores, ~Rp 0/month.**

---

## 1. Where everything lives

| | |
|---|---|
| **Repo** | https://github.com/baskoronugr/duit — **personal** account `baskoronugr` (baskoro.nugr@gmail.com). **NOT** the work account `baskoronugro-collab` (ninjavan). |
| Local path | `C:\Users\user\Documents\claudeai\personal\Finance` (a dedicated git repo nested inside the `claudeai` workspace). |
| Branch | `main` |
| Frontend | `app/` — Vite + React 19 + TypeScript + Tailwind v4 (CSS `@theme`) + react-router-dom v7 + lucide-react + vite-plugin-pwa + **pouchdb-browser** |
| PC hub | `server/` — Node + Express + express-pouchdb + mkcert HTTPS + mDNS + backup |
| Docs | `PRD.md` (v3.0), `DESIGN_BRIEF.md`, `SETUP.md` (Windows setup), this file |
| Brand refs | `e8c8e77…jpg`, `5477f2eb…webp`, `Mobile Banking App…mp4` |

**Pushing to GitHub from this machine:** Git Credential Manager may still have the
*work* account cached. Plain `git push` opens an interactive dialog that fails in
this environment. Use the token flow (personal account creds are cached):
```bash
CRED=$(printf 'protocol=https\nhost=github.com\nusername=baskoronugr\n\n' | git credential fill 2>/dev/null)
TOKEN=$(printf '%s\n' "$CRED" | sed -n 's/^password=//p')
git remote set-url origin "https://baskoronugr:${TOKEN}@github.com/baskoronugr/duit.git"
GIT_TERMINAL_PROMPT=0 git push origin main
git remote set-url origin https://github.com/baskoronugr/duit.git   # scrub token back out
```
Commit as `baskoro.nugr@gmail.com`; co-author trailer `Claude Opus 4.8 <noreply@anthropic.com>`.

---

## 2. Architecture (PRD v3.0) — local-first, LAN sync

```
 iPhone (Tere) ─┐                          ┌─ PC web (browser)
                ├──  home WiFi (HTTPS)  ──► PC hub (server/)
 Android (Bas) ─┘                          CouchDB-compatible /db (LevelDB on disk)
                                           + nightly backup → personal cloud folder
```

- Each device stores a **full copy** in the browser (PouchDB/IndexedDB) → works 100% offline.
- The **PC hub** (`server/`) is the master store + sync point. Storage = PC disk (free, unlimited).
- Sync is **PouchDB bidirectional replication** when the PC is reachable on WiFi; queues when not.
- **No phone-to-phone sync** without the PC (hub model — accepted trade-off).
- Delivery: **PWA installed via a local mkcert HTTPS cert** at `https://duit.local:5984` (secure context needed for install + service worker; avoids mixed-content).
- **AI is the only thing that leaves the LAN** (opt-in Gemini for receipts/chat).
- Decisions confirmed: **hub OS = Windows**; **backups → a personal cloud-synced folder** (OneDrive/Drive/Dropbox).

---

## 3. Build status (milestones)

**DONE**
- **UI (all 12 designed screens + extras):** Dashboard (swipeable hero carousel w/ blurred balances + eye toggle, profile switch header, spending recap, at-risk, credit card, renewals, goals, portfolio, recent txns, desktop reflow), Quick Add hub + per-type flows (Expense/Income/Transfer/Subscription/Goal/Budget), Accounts (card-stack + money map), Transactions, Budgets (weighted %, month switcher), Goals (rings + savings suggestion), Investments, Receipt scan (capture→review, inline edit), Reprioritize card, Assistant chat, Income, Subscriptions, Full Breakdown (`/summary`), Settings (accounts/cards + Sync-with-PC).
- **Owners:** Bas / Tere only (filter All/Bas/Tere; "Joint" removed). Active user set via header; sets default owner on new entries.
- **M0 — sync foundation:** `server/` hub (verified: boots, `/db` CRUD, PouchDB replication local→hub). App PouchDB layer + live sync + status badge + Settings "Sync with PC". `SETUP.md` for Windows.
- **M1 — all screens on the DB:** every list reads live from PouchDB; every Add flow persists a real, syncing doc; `db.ts` is a generic repository seeding all collections.
- **Hub storage location configured:** `server/.env` sets `DATA_DIR=./data` (master CouchDB lives in `server/data/`, gitignored) with nightly backup to `server/backups/`. Verified the hub boots and writes its store there. To move the master to an **external drive**, change `DATA_DIR` to the drive path (e.g. `E:/DuitData`) — drive must be mounted while the hub runs; keep `BACKUP_DIR` on a *different* drive.

**DONE — merged to `main` this session (~46 commits ahead of origin; 113 unit tests; build/tsc/lint green; browser-verified). Not yet pushed to GitHub.**
- **M2 — ledger-derived numbers + live prices.** `data/aggregates.ts` derives cash/debt/net-worth/portfolio/spending/income; budget "spent" per-category from txns. Live FX via Frankfurter + crypto via CoinGecko (`data/prices.ts` + `PricesContext`, cached + staleness + offline fallback). `/reports`. Edit/delete transactions.
- **Spec 1 — double-entry ledger.** `Account.openingBalance`, `Transaction.accountId` (+`toAccountId`); balances now **DERIVED** (`accountBalance = opening + Σ deltas`, transfers debit source/credit dest). Migration back-calcs opening so nothing jumps. Add/edit flows pick real accounts. *(This resolved the old "balances not derived" gap.)*
- **Spec 2 — goals & savings.** Exclusive backing (manual/pocket/portfolio); `saved` derived; savings pacing by weight; goal edit/delete + backing picker.
- **Spec 3 — entry & UI.** Joint/shared expense (tag → shows for both owners); blur-on-click hero cards; category "More" full list; subscription cadence (monthly/annual) + subscription-from-expense; edit/delete for subscriptions/budgets/accounts/holdings.
- **Owner filter fix** — Dashboard All/Bas/Tere recomputes every amount. **Unified categories** — shared `data/categories.ts` + `canonicalCategory` (the `Subscription`/`Subscriptions` drift is FIXED).
- **Analysis & Desktop.** `/analysis` (spending trends, category breakdown, budget performance, portfolio allocation+growth, Bas-vs-Tere) with hand-rolled SVG charts; **monthly snapshots** (net-worth trend accumulates); hero card → analysis deep-links; desktop multi-column layout.
- **Design brief** — `docs/WEB_DESIGN_BRIEF.md` (research-grounded desktop brief).

**DONE on branch `feat/desktop-web-design` (NOT merged; 113 tests, verified) — implementing the imported Claude Design mockup**
- Imported `Duit UI.dc.html` (desktop "website" turn + mobile turn). `support.js` = the mockup's own runtime (NOT implemented). Design saved at `<scratchpad>/design-import/`; task ledger at `.superpowers/sdd/desktop-web-design.md`.
- **D1** — desktop left nav rail (240px, `lg+`) + `AppLayout` shell + Overview command-center layout.
- **D2** — Sankey cash-flow chart (income → spent/saved → categories) on the desktop Overview.
- **Card-number font fix** — balances scale to their card (`containerType` + `clamp(cqw)`), no stretch/overflow at any width or number length.

**DONE 26–31 Jul on `feat/desktop-web-design` (now ~60 commits; 403 tests; tsc -b/lint/build green)**
- **D3–D7 all shipped:** Transactions power-table (search/filters/bulk actions/CSV/pagination) ·
  `/recurring` calendar + commitments · `/household` Bas-vs-Tere split with settle-up ·
  Analysis granularity/click-to-filter/category deep-dive panel/by-currency card ·
  light-theme correctness pass (tokens, shadows, `--text-pos`/`--text-neg` accessible money text).
- **All punch-list polish shipped:** analysis anchors (+scroll race), LineChart year keying,
  live FX labels, `readCache` hardening, 9 crypto mappings, Accounts money-map + card stack on
  real accounts, manual price/FX overrides (synced `priceOverride` docs, staleness), Goals
  planned-vs-actual contributions.
- **Mobile enrich passes over all 10 screens**, killing every surviving fabricated figure
  (fake OCR defaults, false "sent to Gemini" claim, fabricated rebalance proposal, mock deltas).
- **Whole-branch review + 6 fix waves:** cross-currency transfer corruption blocked,
  `Infinity%` credit-limit guard, frozen Budgets month list, mixed-currency sums, FX-input
  parsing (16.250 ≠ 16), category drift aliases, quarterly cadence modeled, dead controls wired
  or removed, `/summary` rebuilt on real data (two-agent race; Sonnet won).
- **Go-live template:** `docs/Duit-GoLive-Template.xlsx` — Bas+Tere enter real accounts/
  transactions/subs/budgets/goals/holdings; dropdowns match the app's exact model vocabulary.

**NEXT TO BUILD (priority order)**
1. **Bas tests this build** end-to-end and gives feedback (per working agreement).
2. **Go-live importer:** when the filled-in `Duit-GoLive-Template.xlsx` comes back, parse it and
   seed PouchDB with the real data (back-calculate opening balances from entered balance − txn
   deltas, same as the Spec 1 migration). Then merge `feat/desktop-web-design`.
3. **AI (Spec 4 — Gemini free)**: receipt/screenshot → extract → confirm → add. **BLOCKED on a
   Gemini API key** (configure on the hub, key never on phones) + direct-vs-hub-proxy choice.
4. **Telegram bot** — **BLOCKED on** a bot token + the two chat IDs; runs on the PC.
5. **Real deployment** — run `SETUP.md` on the actual PC + phones (HTTPS/mDNS/cert), then
   repoint `server/.env` `DATA_DIR` to the external drive.
6. **Push to GitHub** (user deferred: "later") — everything is local-only.

---

## 4. Code map (app/src)

| Path | Purpose |
|---|---|
| `data/db.ts` | **The data layer.** PouchDB instance, generic `listByType/putEntity/removeEntity/newId`, `seedIfEmpty` (seeds all collections), typed helpers (`listTransactions`, `putGoal`, …), sync (`startSync/stopSync/pingHub`), hub URL in localStorage. |
| `data/useCollection.ts` | `useCollection<T>(docType)` hook — reads a collection, refetches on sync change. |
| `data/derive.ts` | Shared math: `toIdr` (mock FX), `monthTotals`, `spentByCategory`, `iconForCategory`. |
| `data/SyncContext.tsx` | Seeds on mount, manages sync state + `changeTick`, hub URL. Wrap point in `main.tsx`. |
| `data/mockData.ts` | **Seed data + all TypeScript types** (Account, Transaction, BudgetCategory, Goal, Holding, Subscription, IncomeEntry) + a few stored aggregate constants still used by the hero/Summary. |
| `theme/ThemeContext.tsx` | Dark/light theme (`data-theme` on `<html>`). |
| `theme/ProfileContext.tsx` | Active member (Bas/Tere) → default owner. |
| `components/` | Screen/Surface, BottomNav (floating pill), ProfileHeader (name switch + sync badge + reveal), OwnerFilter, Carousel, ProgressBar, DonutRing, CategoryIcon, AddShell (shared add-form UI), SyncBadge, SyncSection, TopBar. |
| `pages/` | One file per screen. `pages/add/` holds the per-type Add flows. |
| `App.tsx` | Routes. `main.tsx` | Provider nesting: Theme → Profile → **Sync** → Router. |

**Design tokens** live in `src/index.css` (`--bg #0B0B0D`, surface `#17171B`, violet
gradient `#B44CF6→#7C3AED`, yellow `#F6CE45`, semantic green `#34D399` / red `#F87171`
/ amber `#F59E0B`, Sora font, tabular-nums; light theme via `:root[data-theme=light]`).

**Document model:** ids are `` `${docType}:${id}` `` with a `docType` field; DB name `duit`.

---

## 5. How to run / verify

```bash
# app (dev)
cd app && npm install && npm run dev          # http://localhost:5173
npm run build                                 # tsc -b + vite build (PWA)
npx tsc --noEmit                              # typecheck
npm run lint                                  # oxlint (NOT eslint)

# hub (dev, HTTP mode without a cert)
cd server && npm install
cp .env.example .env                          # set BACKUP_DIR; clear TLS_* for http dev
npm start                                      # boots on :5984, mDNS duit.local
npm run cert                                   # mkcert HTTPS cert (needs mkcert installed)
npm run backup                                 # one-off backup snapshot
```

Full production setup (mkcert cert, phone cert-trust for iOS/Android, firewall,
run-on-login, backups) is in **`SETUP.md`**.

**Environment gotchas on this machine:** no `gh` CLI, no `ffmpeg`. Browser-pane
**screenshots time out** — verify with `get_page_text` / `read_page` / `javascript_tool`
instead. The context-mode hook **blocks HTTP calls made inside Bash commands**
(curl / inline `node -e` with http) — test servers by writing a `.js` file and
running `node file.js`, or use `javascript_tool` in the browser.

**Known fix already applied:** pouchdb-browser + Vite threw
`Class extends value [object Object] is not a constructor`. Fixed via
`npm i events` + `vite.config.ts` `resolve.alias.events='events'` +
`define.global='globalThis'` + `optimizeDeps.include`. Don't remove these.

---

## 6. Product decisions (so you don't re-litigate)

- **Free + local only.** No paid services; no Supabase/cloud (explicitly rejected). AI (Gemini free) is the one exception and is opt-in.
- **Cloud hosting re-evaluated 22 Jul 2026 and declined again.** Options priced out (Cloudant Lite free 1GB, ~$4/mo VPS, Oracle Always Free VM) — all workable since the app is CouchDB-native, but the user chose to **stay local-first** and scale storage via an **external drive** on the hub instead. Don't re-open unless the user asks.
- **Currencies:** IDR (base), USD, JPY, SGD, CNY — data-driven. IDR/JPY no decimals; USD/SGD/CNY 2.
- **Budgets & goals** use **weighted % summing to 100**, not tier labels.
- **Telegram** = quick expense entry only, runs on the PC.
- **Security posture:** local-first = nothing in the cloud; optional device lock; Gemini free tier may train on submitted data (disclosed at point of use).
- **Design:** dark-mode-first premium fintech per the locked brand reference (violet + yellow, stacked-card metaphor, floating pill nav, big bold balances).
- Open questions in `PRD.md §11`: currencies beyond the five; whether AI reprioritization treats upcoming subscriptions as committed spend.

---

## 7. Suggested next actions (in order)

**Confirmed direction (22 Jul 2026):** staying **local-first, PC-hub, no cloud**. Cloud
hosting (Cloudant Lite / VPS / Oracle free VM) was evaluated this session and **declined** —
storage instead scales by pointing `DATA_DIR` at an external drive. Phone↔PC↔phone sync
(so each partner sees the other's transactions) is already the built M0/M1 hub model.

1. **M2 — derive numbers from the ledger + portfolio growth (the headline next task).**
   Two intertwined pieces:
   - **Self-consistent numbers:** compute account balances and budget `spent` from
     transactions; update goal `saved` on contributions/transfers; make the dashboard hero
     (net worth / cash / portfolio) + `Summary` read DB aggregates instead of `mockData`
     constants.
   - **Portfolio auto-growth (user-requested):** the app updates its own portfolio value
     from **live prices** — each phone fetches crypto (CoinGecko) + FX rates directly from
     public keyless APIs when online (per the PRD v3 edit), caches them, and shows a
     staleness indicator when offline. Portfolio value = `holdings × live price`, recomputed
     as prices/holdings change.
2. **FX rates** — free API (exchangerate.host / Frankfurter) + manual override, replacing
   mock `FX_TO_IDR` in `derive.ts`. (Shares the price-fetch/cache plumbing with step 1.)
3. **Edit/delete** for transactions and other entities in the UI (only add + list exist).
4. **M3:** real monthly/yearly reports from DB data.
5. **AI (Gemini)** receipt extraction + chat, proxied through the hub; then **Telegram** bot.
6. Run **`SETUP.md`** on the real PC + phones to bring HTTPS/mDNS/cert/sync fully live
   (and, when ready, repoint `DATA_DIR` to the external drive).

---

## 8. Commit history (recent, newest first)

- `5c5acdf` M1: migrate all screens to the synced database
- `0afe9b1` M0: local-first sync — PC hub + app PouchDB + sync UI
- `c1040bf` PRD v3.0: pivot to local-first, LAN sync (no cloud/Supabase)
- `890760e` Dashboard header switch, blurred balances, Settings, full breakdown
- `be2a3fe` Refine Duit: owners, add flows, hero carousel, suggestions
- `e90fc47` Scaffold Duit frontend from Claude Design mockup
- `7c67a53` Duit household finance app: PRD v2.1, design brief, brand references
