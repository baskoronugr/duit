import { describe, it, expect, beforeEach } from 'vitest'
import {
  parseFrankfurter,
  parseCoinGecko,
  refreshPrices,
  getFxToIdr,
  getFeedFxToIdr,
  getCryptoUsd,
  getPricesMeta,
  DEFAULT_FX,
  STALE_MS,
  CRYPTO_IDS,
  OVERRIDE_STALE_MS,
  isStaleTimestamp,
  formatAge,
  applyFxOverrides,
  findHoldingOverride,
  findFxOverride,
  fxRateInfo,
  shouldInvalidateHoldingOverride,
  type PriceOverride,
} from './prices'

/** Minimal in-memory Storage stand-in — tests never touch real localStorage. */
function makeFakeStorage(): Storage {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    removeItem: (key: string) => {
      map.delete(key)
    },
    clear: () => map.clear(),
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    get length() {
      return map.size
    },
  } as Storage
}

describe('parseFrankfurter', () => {
  it('inverts rates-per-IDR into IDR-per-unit', () => {
    const fx = parseFrankfurter({ rates: { USD: 0.0000615, JPY: 0.00925, SGD: 0.000083, CNY: 0.00044 } })
    expect(fx.USD).toBeCloseTo(16_260, 0)
    expect(fx.JPY).toBeCloseTo(108.1, 0)
  })

  it('returns an empty object for malformed payloads', () => {
    expect(parseFrankfurter(null)).toEqual({})
    expect(parseFrankfurter({})).toEqual({})
    expect(parseFrankfurter({ rates: 'nope' })).toEqual({})
  })

  it('skips non-numeric or zero rates', () => {
    const fx = parseFrankfurter({ rates: { USD: 0, JPY: 'bad' } })
    expect(fx.USD).toBeUndefined()
    expect(fx.JPY).toBeUndefined()
  })
})

describe('parseCoinGecko', () => {
  it('extracts usd price for each requested coin id', () => {
    const out = parseCoinGecko({ bitcoin: { usd: 65_000 } }, ['bitcoin'])
    expect(out).toEqual({ bitcoin: 65_000 })
  })

  it('returns an empty object for malformed payloads', () => {
    expect(parseCoinGecko(null, ['bitcoin'])).toEqual({})
    expect(parseCoinGecko({ bitcoin: {} }, ['bitcoin'])).toEqual({})
  })
})

describe('refreshPrices', () => {
  let storage: Storage

  beforeEach(() => {
    storage = makeFakeStorage()
  })

  it('fetches, caches, and returns a snapshot on success', async () => {
    const fetchFn = (async (url: string | URL | Request) => {
      const href = String(url)
      if (href.includes('frankfurter')) {
        return {
          json: async () => ({ rates: { USD: 0.0000615, JPY: 0.00925, SGD: 0.000083, CNY: 0.00044 } }),
        } as Response
      }
      return { json: async () => ({ bitcoin: { usd: 65_000 } }) } as Response
    }) as typeof fetch

    const snapshot = await refreshPrices({ fetchFn, storage })

    expect(snapshot.fxToIdr.IDR).toBe(1)
    expect(snapshot.fxToIdr.USD).toBeCloseTo(16_260, 0)
    expect(snapshot.cryptoUsd.bitcoin).toBe(65_000)
    expect(snapshot.fetchedAt).toBeGreaterThan(0)

    // cache was written and is readable back
    expect(getFxToIdr(storage).USD).toBeCloseTo(16_260, 0)
    expect(getCryptoUsd('bitcoin', storage)).toBe(65_000)
  })

  it('falls back to DEFAULT_FX and empty crypto when fetch rejects and nothing is cached, and never throws', async () => {
    const fetchFn = (async () => {
      throw new Error('network down')
    }) as unknown as typeof fetch

    const snapshot = await refreshPrices({ fetchFn, storage })

    expect(snapshot.fxToIdr).toEqual(DEFAULT_FX)
    expect(snapshot.cryptoUsd).toEqual({})
  })

  it('falls back to the last cached snapshot when a later fetch fails', async () => {
    const goodFetch = (async (url: string | URL | Request) => {
      const href = String(url)
      if (href.includes('frankfurter')) {
        return { json: async () => ({ rates: { USD: 0.0000615 } }) } as Response
      }
      return { json: async () => ({ bitcoin: { usd: 70_000 } }) } as Response
    }) as typeof fetch
    await refreshPrices({ fetchFn: goodFetch, storage })

    const badFetch = (async () => {
      throw new Error('offline')
    }) as unknown as typeof fetch
    const snapshot = await refreshPrices({ fetchFn: badFetch, storage })

    expect(snapshot.cryptoUsd.bitcoin).toBe(70_000)
  })
})

describe('CRYPTO_IDS', () => {
  it('maps every currently-holdable/seeded coin symbol to its CoinGecko id', () => {
    expect(CRYPTO_IDS).toMatchObject({
      btc: 'bitcoin',
      eth: 'ethereum',
      sol: 'solana',
      usdt: 'tether',
      usdc: 'usd-coin',
      bnb: 'binancecoin',
      xrp: 'ripple',
      ada: 'cardano',
      doge: 'dogecoin',
    })
  })

  it('degrades gracefully for a symbol with no mapping — a plain undefined, never a wrong/fallback coin id', () => {
    expect(CRYPTO_IDS['not-a-real-symbol']).toBeUndefined()
  })
})

describe('readCache validation (via getFxToIdr/getCryptoUsd/getPricesMeta)', () => {
  it('treats a cache entry missing fxToIdr as a miss, falling back to DEFAULT_FX', () => {
    const storage = makeFakeStorage()
    storage.setItem('duit-prices', JSON.stringify({ cryptoUsd: { bitcoin: 65_000 }, fetchedAt: Date.now() }))

    expect(getFxToIdr(storage)).toEqual(DEFAULT_FX)
    expect(getPricesMeta(storage)).toEqual({ fetchedAt: null, stale: true })
  })

  it('treats a cache entry missing cryptoUsd as a miss', () => {
    const storage = makeFakeStorage()
    storage.setItem('duit-prices', JSON.stringify({ fxToIdr: DEFAULT_FX, fetchedAt: Date.now() }))

    expect(getCryptoUsd('bitcoin', storage)).toBeUndefined()
    expect(getPricesMeta(storage)).toEqual({ fetchedAt: null, stale: true })
  })

  it('treats fxToIdr/cryptoUsd of the wrong shape (not objects) as a miss', () => {
    const storage = makeFakeStorage()
    storage.setItem('duit-prices', JSON.stringify({ fxToIdr: 'nope', cryptoUsd: 'also nope', fetchedAt: Date.now() }))

    expect(getFxToIdr(storage)).toEqual(DEFAULT_FX)
    expect(getCryptoUsd('bitcoin', storage)).toBeUndefined()
  })

  it('treats null fxToIdr/cryptoUsd as a miss (typeof null === "object" but it is not object-shaped data)', () => {
    const storage = makeFakeStorage()
    storage.setItem('duit-prices', JSON.stringify({ fxToIdr: null, cryptoUsd: null, fetchedAt: Date.now() }))

    expect(getFxToIdr(storage)).toEqual(DEFAULT_FX)
    expect(getPricesMeta(storage)).toEqual({ fetchedAt: null, stale: true })
  })

  it('treats a top-level array (typeof "object" but not a valid snapshot shape) as a miss', () => {
    const storage = makeFakeStorage()
    storage.setItem('duit-prices', JSON.stringify([1, 2, 3]))

    expect(getFxToIdr(storage)).toEqual(DEFAULT_FX)
    expect(getPricesMeta(storage)).toEqual({ fetchedAt: null, stale: true })
  })

  it('still accepts a well-formed cached snapshot', () => {
    const storage = makeFakeStorage()
    const fetchedAt = Date.now()
    storage.setItem('duit-prices', JSON.stringify({ fxToIdr: DEFAULT_FX, cryptoUsd: { bitcoin: 65_000 }, fetchedAt }))

    expect(getFxToIdr(storage)).toEqual(DEFAULT_FX)
    expect(getCryptoUsd('bitcoin', storage)).toBe(65_000)
    expect(getPricesMeta(storage).fetchedAt).toBe(fetchedAt)
  })
})

describe('getPricesMeta', () => {
  it('reports stale:true and fetchedAt:null when nothing is cached', () => {
    const storage = makeFakeStorage()
    expect(getPricesMeta(storage)).toEqual({ fetchedAt: null, stale: true })
  })

  it('reports stale:true when fetchedAt is older than STALE_MS', () => {
    const storage = makeFakeStorage()
    const oldFetchedAt = Date.now() - STALE_MS - 1_000
    storage.setItem('duit-prices', JSON.stringify({ fxToIdr: DEFAULT_FX, cryptoUsd: {}, fetchedAt: oldFetchedAt }))

    const meta = getPricesMeta(storage)
    expect(meta.fetchedAt).toBe(oldFetchedAt)
    expect(meta.stale).toBe(true)
  })

  it('reports stale:false when fetchedAt is recent', () => {
    const storage = makeFakeStorage()
    storage.setItem('duit-prices', JSON.stringify({ fxToIdr: DEFAULT_FX, cryptoUsd: {}, fetchedAt: Date.now() }))

    expect(getPricesMeta(storage).stale).toBe(false)
  })
})

function fxOverride(overrides: Partial<PriceOverride> = {}): PriceOverride {
  return { id: 'USD', key: 'USD', kind: 'fx', value: 20_000, currency: 'IDR', setAt: Date.now(), ...overrides }
}

function holdingOverride(overrides: Partial<PriceOverride> = {}): PriceOverride {
  return { id: 'antam', key: 'antam', kind: 'holding', value: 40_000_000, currency: 'IDR', setAt: Date.now(), ...overrides }
}

describe('isStaleTimestamp', () => {
  it('treats null as stale (never set)', () => {
    expect(isStaleTimestamp(null)).toBe(true)
  })

  it('treats a timestamp older than 7 days as stale', () => {
    expect(isStaleTimestamp(Date.now() - OVERRIDE_STALE_MS - 1_000)).toBe(true)
  })

  it('treats a recent timestamp as not stale', () => {
    expect(isStaleTimestamp(Date.now() - 1_000)).toBe(false)
  })
})

describe('formatAge', () => {
  it('formats null as "never"', () => {
    expect(formatAge(null)).toBe('never')
  })

  it('formats a few days old as "Nd ago"', () => {
    expect(formatAge(Date.now() - 3 * 24 * 60 * 60 * 1000)).toBe('3d ago')
  })

  it('formats under a minute as "just now"', () => {
    expect(formatAge(Date.now())).toBe('just now')
  })
})

describe('findHoldingOverride / findFxOverride', () => {
  it('finds a holding override by key, ignoring fx-kind overrides with the same key', () => {
    const overrides = [holdingOverride({ id: 'antam', key: 'antam' }), fxOverride({ id: 'antam', key: 'antam' })]
    const found = findHoldingOverride('antam', overrides)
    expect(found?.kind).toBe('holding')
  })

  it('returns undefined when no override matches', () => {
    expect(findHoldingOverride('bbca', [holdingOverride({ key: 'antam' })])).toBeUndefined()
    expect(findFxOverride('USD', [])).toBeUndefined()
  })

  it('finds an fx override by currency code', () => {
    const found = findFxOverride('USD', [fxOverride({ key: 'USD', value: 20_000 })])
    expect(found?.value).toBe(20_000)
  })
})

describe('applyFxOverrides', () => {
  it('replaces only the overridden currency, leaving the rest of the feed map untouched', () => {
    const fx = { ...DEFAULT_FX }
    const out = applyFxOverrides(fx, [fxOverride({ key: 'USD', value: 20_000 })])
    expect(out.USD).toBe(20_000)
    expect(out.JPY).toBe(DEFAULT_FX.JPY)
    expect(out.IDR).toBe(1)
  })

  it('is a no-op with no overrides', () => {
    const fx = { ...DEFAULT_FX }
    expect(applyFxOverrides(fx, [])).toEqual(fx)
  })

  it('ignores a holding-kind override even if its key happens to match a currency code', () => {
    const fx = { ...DEFAULT_FX }
    const out = applyFxOverrides(fx, [holdingOverride({ key: 'USD', value: 999 })])
    expect(out.USD).toBe(DEFAULT_FX.USD)
  })
})

describe('getFxToIdr with overrides (resolution order: manual > live/cached feed > DEFAULT_FX)', () => {
  it('a manual override wins over a fresh live-cached rate', () => {
    const storage = makeFakeStorage()
    storage.setItem('duit-prices', JSON.stringify({ fxToIdr: { ...DEFAULT_FX, USD: 16_260 }, cryptoUsd: {}, fetchedAt: Date.now() }))

    const withOverride = getFxToIdr(storage, [fxOverride({ key: 'USD', value: 25_000 })])
    expect(withOverride.USD).toBe(25_000)
  })

  it('with no override, the live/cached feed value passes through unchanged', () => {
    const storage = makeFakeStorage()
    storage.setItem('duit-prices', JSON.stringify({ fxToIdr: { ...DEFAULT_FX, USD: 16_260 }, cryptoUsd: {}, fetchedAt: Date.now() }))

    expect(getFxToIdr(storage, [])).toEqual(getFeedFxToIdr(storage))
    expect(getFxToIdr(storage, []).USD).toBe(16_260)
  })

  it('cached feed value beats the hardcoded DEFAULT_FX fallback when nothing is overridden', () => {
    const storage = makeFakeStorage()
    storage.setItem('duit-prices', JSON.stringify({ fxToIdr: { ...DEFAULT_FX, USD: 17_500 }, cryptoUsd: {}, fetchedAt: Date.now() }))
    expect(getFxToIdr(storage, []).USD).toBe(17_500)
    expect(getFxToIdr(storage, []).USD).not.toBe(DEFAULT_FX.USD)
  })

  it('clearing the override (empty list again) falls back to the feed value', () => {
    const storage = makeFakeStorage()
    storage.setItem('duit-prices', JSON.stringify({ fxToIdr: { ...DEFAULT_FX, USD: 16_260 }, cryptoUsd: {}, fetchedAt: Date.now() }))

    expect(getFxToIdr(storage, [fxOverride({ key: 'USD', value: 25_000 })]).USD).toBe(25_000)
    // override removed
    expect(getFxToIdr(storage, []).USD).toBe(16_260)
  })

  it('with nothing cached and no override, falls back to DEFAULT_FX', () => {
    const storage = makeFakeStorage()
    expect(getFxToIdr(storage, [])).toEqual(DEFAULT_FX)
  })
})

describe('shouldInvalidateHoldingOverride', () => {
  it('is false when there is no override to invalidate', () => {
    expect(shouldInvalidateHoldingOverride(undefined, 'USD', 'IDR')).toBe(false)
  })

  it('is false when priceCurrency is unchanged, even with an active override', () => {
    const override = holdingOverride({ currency: 'USD' })
    expect(shouldInvalidateHoldingOverride(override, 'USD', 'USD')).toBe(false)
  })

  it('is true when priceCurrency changed while an override is active — it would otherwise convert at a stale rate', () => {
    const override = holdingOverride({ currency: 'USD' })
    expect(shouldInvalidateHoldingOverride(override, 'USD', 'IDR')).toBe(true)
  })

  it('is true regardless of which currencies are involved, as long as they differ and an override exists', () => {
    const override = holdingOverride({ currency: 'IDR' })
    expect(shouldInvalidateHoldingOverride(override, 'IDR', 'SGD')).toBe(true)
  })
})

describe('fxRateInfo', () => {
  it('reports source "manual" and the override setAt/staleness when an override is present', () => {
    const oldSetAt = Date.now() - OVERRIDE_STALE_MS - 1_000
    const info = fxRateInfo('USD', [fxOverride({ key: 'USD', value: 25_000, setAt: oldSetAt })], DEFAULT_FX, {
      fetchedAt: Date.now(),
      stale: false,
    })
    expect(info).toEqual({ currency: 'USD', rateToIdr: 25_000, source: 'manual', setAt: oldSetAt, stale: true })
  })

  it('reports source "live" when no override and the feed is fresh (meta.stale false)', () => {
    const fetchedAt = Date.now()
    const info = fxRateInfo('USD', [], { ...DEFAULT_FX, USD: 16_260 }, { fetchedAt, stale: false })
    expect(info.source).toBe('live')
    expect(info.rateToIdr).toBe(16_260)
    expect(info.stale).toBe(false)
  })

  it('reports source "cached" when no override and the feed is beyond the 6h refresh window', () => {
    const fetchedAt = Date.now() - 1_000
    const info = fxRateInfo('USD', [], DEFAULT_FX, { fetchedAt, stale: true })
    expect(info.source).toBe('cached')
  })

  it('reports source "cached" and stale:true when prices were never fetched', () => {
    const info = fxRateInfo('USD', [], DEFAULT_FX, { fetchedAt: null, stale: true })
    expect(info.source).toBe('cached')
    expect(info.stale).toBe(true)
    expect(info.setAt).toBeNull()
  })

  it('a 7-day-old cached feed value is flagged stale even though nothing overrides it', () => {
    const fetchedAt = Date.now() - OVERRIDE_STALE_MS - 1_000
    const info = fxRateInfo('USD', [], DEFAULT_FX, { fetchedAt, stale: true })
    expect(info.stale).toBe(true)
  })
})
