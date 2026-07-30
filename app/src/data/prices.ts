import type { CurrencyCode } from './currency'

/** IDR value of 1 unit of each currency. */
export type FxToIdr = Record<CurrencyCode, number>

/** Offline default — mirrors the previously hardcoded rates in derive.ts. */
export const DEFAULT_FX: FxToIdr = { IDR: 1, USD: 16_250, JPY: 108, SGD: 12_050, CNY: 2_250 }

/**
 * Maps a holding id to its CoinGecko coin id. Only symbols listed here get a live price; a
 * holding whose id isn't a key here (an "unmapped symbol") simply gets `undefined` from this
 * lookup — every caller treats that as "not live" and falls back to the holding's stored
 * `currentValue` rather than pricing it at zero (see `aggregates.holdingValue` and
 * `analysis.byCurrencyBreakdown`).
 */
export const CRYPTO_IDS: Record<string, string> = {
  btc: 'bitcoin',
  eth: 'ethereum',
  sol: 'solana',
  usdt: 'tether',
  usdc: 'usd-coin',
  bnb: 'binancecoin',
  xrp: 'ripple',
  ada: 'cardano',
  doge: 'dogecoin',
}

export interface PricesSnapshot {
  fxToIdr: FxToIdr
  cryptoUsd: Record<string, number>
  fetchedAt: number
}

const CACHE_KEY = 'duit-prices'

/** How old a cached snapshot can be before it's considered stale. */
export const STALE_MS = 6 * 60 * 60 * 1000

const FX_URL = 'https://api.frankfurter.dev/v1/latest?base=IDR&symbols=USD,JPY,SGD,CNY'
/** The non-IDR currencies Frankfurter is asked for above — used only to enumerate which symbols
 *  to read back out of its response in `parseFrankfurter`. Nothing crypto-related; despite the
 *  name this used to carry, it has never been the CoinGecko id list (see `CRYPTO_IDS`). */
const FX_CURRENCIES: CurrencyCode[] = ['USD', 'JPY', 'SGD', 'CNY']

function cryptoUrl(ids: string[]): string {
  return `https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=usd`
}

/** Converts a Frankfurter `{ rates: { USD: <USD per 1 IDR>, ... } }` payload into IDR-per-unit rates. */
export function parseFrankfurter(json: unknown): Partial<FxToIdr> {
  const out: Partial<FxToIdr> = {}
  if (!json || typeof json !== 'object' || !('rates' in json)) return out
  const rates = (json as { rates?: unknown }).rates
  if (!rates || typeof rates !== 'object') return out
  for (const currency of FX_CURRENCIES) {
    const rate = (rates as Record<string, unknown>)[currency]
    if (typeof rate === 'number' && rate > 0) {
      out[currency] = 1 / rate
    }
  }
  return out
}

/** Extracts `{ [coinId]: usdPrice }` from a CoinGecko `/simple/price` payload. */
export function parseCoinGecko(json: unknown, ids: string[]): Record<string, number> {
  const out: Record<string, number> = {}
  if (!json || typeof json !== 'object') return out
  for (const id of ids) {
    const entry = (json as Record<string, unknown>)[id]
    if (entry && typeof entry === 'object') {
      const usd = (entry as Record<string, unknown>).usd
      if (typeof usd === 'number') out[id] = usd
    }
  }
  return out
}

/** A plain, non-null, non-array object — the shape both `fxToIdr` and `cryptoUsd` must have. */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/**
 * A cached snapshot is only usable if `fxToIdr` and `cryptoUsd` are both present and object-shaped
 * — a corrupted/partial cache entry (missing field, wrong type, `null`, or a top-level array) is
 * rejected here rather than handed to callers with `undefined` fields.
 */
function isValidSnapshot(value: unknown): value is PricesSnapshot {
  if (!isPlainRecord(value)) return false
  return isPlainRecord(value.fxToIdr) && isPlainRecord(value.cryptoUsd)
}

function readCache(storage?: Storage): PricesSnapshot | null {
  const s = storage ?? safeLocalStorage()
  if (!s) return null
  try {
    const raw = s.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isValidSnapshot(parsed)) return null
    return parsed
  } catch {
    return null
  }
}

function writeCache(snapshot: PricesSnapshot, storage?: Storage): void {
  const s = storage ?? safeLocalStorage()
  if (!s) return
  try {
    s.setItem(CACHE_KEY, JSON.stringify(snapshot))
  } catch {
    // storage unavailable or full — ignore, in-memory snapshot is still returned
  }
}

function safeLocalStorage(): Storage | undefined {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

function defaultSnapshot(): PricesSnapshot {
  return { fxToIdr: { ...DEFAULT_FX }, cryptoUsd: {}, fetchedAt: 0 }
}

/**
 * Fetches live FX + crypto prices and caches them. Never throws — on any
 * fetch/parse failure it falls back to the last cached snapshot, or a
 * DEFAULT_FX-based snapshot if nothing is cached yet.
 */
export async function refreshPrices(deps?: { fetchFn?: typeof fetch; storage?: Storage }): Promise<PricesSnapshot> {
  const fetchFn = deps?.fetchFn ?? globalThis.fetch
  const storage = deps?.storage

  try {
    const cryptoIds = Object.values(CRYPTO_IDS)
    const [fxRes, cryptoRes] = await Promise.all([fetchFn(FX_URL), fetchFn(cryptoUrl(cryptoIds))])
    const fxJson = await fxRes.json()
    const cryptoJson = await cryptoRes.json()

    const parsedFx = parseFrankfurter(fxJson)
    const fxToIdr: FxToIdr = { ...DEFAULT_FX, ...parsedFx }
    const cryptoUsd = parseCoinGecko(cryptoJson, cryptoIds)

    const snapshot: PricesSnapshot = { fxToIdr, cryptoUsd, fetchedAt: Date.now() }
    writeCache(snapshot, storage)
    return snapshot
  } catch {
    const cached = readCache(storage)
    return cached ?? defaultSnapshot()
  }
}

/**
 * Effective FX rates: the feed (cache-or-default) with manual per-currency overrides applied.
 * This is what `toIdr` and the rest of the app use for conversions — resolution order is manual
 * override > live feed > cached feed > DEFAULT_FX fallback (the last two already implemented by
 * `getFeedFxToIdr`/`readCache`). `overrides` defaults to the live in-memory cache kept fresh by
 * PricesContext; pass it explicitly to test resolution order without touching that module state.
 */
export function getFxToIdr(storage?: Storage, overrides: PriceOverride[] = overridesCache): FxToIdr {
  return applyFxOverrides(getFeedFxToIdr(storage), overrides)
}

/** Cached USD price for a CoinGecko coin id, if any. */
export function getCryptoUsd(coinId: string, storage?: Storage): number | undefined {
  const cached = readCache(storage)
  return cached?.cryptoUsd?.[coinId]
}

/** Freshness of the cached snapshot. */
export function getPricesMeta(storage?: Storage): { fetchedAt: number | null; stale: boolean } {
  const cached = readCache(storage)
  if (!cached || !cached.fetchedAt) return { fetchedAt: null, stale: true }
  const stale = Date.now() - cached.fetchedAt > STALE_MS
  return { fetchedAt: cached.fetchedAt, stale }
}

// ---- manual price / FX overrides -------------------------------------------------------------
//
// Gold, stocks and reksadana have no free price feed, so their values are stale by design; the
// user can set a value by hand. This is a real, synced PouchDB doc (docType: 'priceOverride'), not
// a localStorage cache entry — it must reach both phones through the hub. `db.ts` owns the CRUD
// (listPriceOverrides/putPriceOverride/deletePriceOverride); this module owns resolving overrides
// against the live/cached feed and reporting staleness.

/** `kind: 'holding'` overrides a single holding's total current value (keyed by holding id).
 *  `kind: 'fx'` overrides a currency's IDR-per-unit rate (keyed by CurrencyCode; `currency` on
 *  that doc is always 'IDR' since the value already *is* an IDR rate). */
export type OverrideKind = 'holding' | 'fx'

export interface PriceOverride {
  /** Same value as `key` — required by the generic `putEntity`/`listByType` doc-id convention. */
  id: string
  key: string
  kind: OverrideKind
  value: number
  currency: CurrencyCode
  setAt: number
}

/** An override or cached feed value older than this is flagged with a visible stale indicator. */
export const OVERRIDE_STALE_MS = 7 * 24 * 60 * 60 * 1000

/** `null` (no timestamp at all, e.g. prices never fetched) counts as stale. */
export function isStaleTimestamp(ts: number | null): boolean {
  if (ts === null) return true
  return Date.now() - ts > OVERRIDE_STALE_MS
}

/** Short relative age label: "just now" / "Nm ago" / "Nh ago" / "Nd ago" / "never". */
export function formatAge(ts: number | null): string {
  if (ts === null) return 'never'
  const deltaMs = Math.max(0, Date.now() - ts)
  const mins = Math.floor(deltaMs / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

/** The manual override for one holding, if any. */
export function findHoldingOverride(holdingId: string, overrides: PriceOverride[]): PriceOverride | undefined {
  return overrides.find((o) => o.kind === 'holding' && o.key === holdingId)
}

/** The manual override for one currency's FX rate, if any. */
export function findFxOverride(currency: CurrencyCode, overrides: PriceOverride[]): PriceOverride | undefined {
  return overrides.find((o) => o.kind === 'fx' && o.key === currency)
}

/** Applies manual per-currency FX overrides on top of a feed (cache-or-default) rate map. */
export function applyFxOverrides(fx: FxToIdr, overrides: PriceOverride[]): FxToIdr {
  const out = { ...fx }
  for (const o of overrides) {
    if (o.kind === 'fx' && o.key in out) {
      out[o.key as CurrencyCode] = o.value
    }
  }
  return out
}

export type FxSource = 'manual' | 'live' | 'cached'

export interface FxRateInfo {
  currency: CurrencyCode
  rateToIdr: number
  source: FxSource
  setAt: number | null
  stale: boolean
}

/**
 * Resolves one currency's effective rate + provenance for display: manual override beats the live
 * feed beats the cached feed. `feedMeta` is `getPricesMeta()` — `stale` there uses the 6h
 * refresh-interval threshold (STALE_MS) to distinguish "live" from merely "cached"; the `stale`
 * returned here uses the 7-day OVERRIDE_STALE_MS threshold for the staleness *reminder*.
 */
export function fxRateInfo(
  currency: CurrencyCode,
  overrides: PriceOverride[],
  feedFx: FxToIdr,
  feedMeta: { fetchedAt: number | null; stale: boolean }
): FxRateInfo {
  const override = findFxOverride(currency, overrides)
  if (override) {
    return { currency, rateToIdr: override.value, source: 'manual', setAt: override.setAt, stale: isStaleTimestamp(override.setAt) }
  }
  const source: FxSource = feedMeta.fetchedAt !== null && !feedMeta.stale ? 'live' : 'cached'
  return {
    currency,
    rateToIdr: feedFx[currency],
    source,
    setAt: feedMeta.fetchedAt,
    stale: isStaleTimestamp(feedMeta.fetchedAt),
  }
}

// `overridesCache` mirrors the `priceOverride` PouchDB collection in memory so synchronous callers
// (getFxToIdr's default, holdingValue's default resolver) can see manual overrides without every
// call site needing PouchDB access. PricesContext keeps it fresh via setOverridesCache whenever the
// collection changes; it starts empty, so nothing that doesn't call setOverridesCache is affected.
let overridesCache: PriceOverride[] = []

/** Called by PricesContext whenever the `priceOverride` collection changes. */
export function setOverridesCache(overrides: PriceOverride[]): void {
  overridesCache = overrides
}

/** The manual override for a holding, read from the live in-memory cache (see setOverridesCache). */
export function getHoldingOverride(holdingId: string, overrides: PriceOverride[] = overridesCache): PriceOverride | undefined {
  return findHoldingOverride(holdingId, overrides)
}

/**
 * True when a holding's existing manual override should be invalidated because the holding's
 * `priceCurrency` just changed. `PriceOverride.currency` is captured once, at the moment the
 * override is saved, and is never re-linked afterwards — if the user later edits the holding's
 * `priceCurrency` while a dormant override still exists, keeping that override around would make
 * it silently convert its stored numeric value at the wrong rate from then on. Deleting it forces
 * the user to re-enter the price under the new currency next time they set one, which is safer
 * than guessing a conversion.
 */
export function shouldInvalidateHoldingOverride(
  override: PriceOverride | undefined,
  oldCurrency: CurrencyCode,
  newCurrency: CurrencyCode
): boolean {
  return !!override && oldCurrency !== newCurrency
}

/** Cached FX rates if present, else the offline default — before any manual override. */
export function getFeedFxToIdr(storage?: Storage): FxToIdr {
  const cached = readCache(storage)
  return cached?.fxToIdr ?? { ...DEFAULT_FX }
}
