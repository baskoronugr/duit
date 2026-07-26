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
const CRYPTO_CURRENCIES: CurrencyCode[] = ['USD', 'JPY', 'SGD', 'CNY']

function cryptoUrl(ids: string[]): string {
  return `https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=usd`
}

/** Converts a Frankfurter `{ rates: { USD: <USD per 1 IDR>, ... } }` payload into IDR-per-unit rates. */
export function parseFrankfurter(json: unknown): Partial<FxToIdr> {
  const out: Partial<FxToIdr> = {}
  if (!json || typeof json !== 'object' || !('rates' in json)) return out
  const rates = (json as { rates?: unknown }).rates
  if (!rates || typeof rates !== 'object') return out
  for (const currency of CRYPTO_CURRENCIES) {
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

/** Cached FX rates if present, else the offline default. */
export function getFxToIdr(storage?: Storage): FxToIdr {
  const cached = readCache(storage)
  return cached?.fxToIdr ?? { ...DEFAULT_FX }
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
