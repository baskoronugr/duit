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

## B. Deferred design decisions (need a data-model choice, not a guess)
- [ ] **Account balances are NOT ledger-derived** — still stored/editable `account.balance`.
  Deriving them needs: opening balance per account, transactions linked to accounts by **id**
  (currently by name), and **double-entry transfers** (currently single-leg — destination only
  in the merchant string). Net worth / cash / debt use the stored balance for now.
- [ ] **Goal `saved` is NOT derived** — no contribution model / goal→pocket link exists.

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
