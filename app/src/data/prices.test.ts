import { describe, it, expect, beforeEach } from 'vitest'
import {
  parseFrankfurter,
  parseCoinGecko,
  refreshPrices,
  getFxToIdr,
  getCryptoUsd,
  getPricesMeta,
  DEFAULT_FX,
  STALE_MS,
  CRYPTO_IDS,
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
