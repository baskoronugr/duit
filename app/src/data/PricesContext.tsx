import { createContext, useContext, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { refreshPrices, getPricesMeta, setOverridesCache, type PriceOverride } from './prices'
import { listPriceOverrides } from './db'
import { useSync } from './SyncContext'

interface PricesMeta {
  fetchedAt: number | null
  stale: boolean
}

interface PricesContextValue {
  meta: PricesMeta
  refreshing: boolean
  /** bumps after each successful refresh, so views can re-derive prices */
  tick: number
  refresh: () => Promise<void>
  /** The live `priceOverride` collection — manual holding/FX overrides. */
  overrides: PriceOverride[]
  /** Re-reads overrides from PouchDB and re-renders every subscriber immediately (call this right
   *  after writing/deleting an override so the change is reflected without navigating away). */
  reloadOverrides: () => Promise<void>
}

const PricesContext = createContext<PricesContextValue | undefined>(undefined)

/** 30 minutes */
const REFRESH_INTERVAL_MS = 30 * 60 * 1000

export function PricesProvider({ children }: { children: ReactNode }) {
  const { ready, changeTick } = useSync()
  const [meta, setMeta] = useState<PricesMeta>(() => getPricesMeta())
  const [refreshing, setRefreshing] = useState(false)
  const [tick, setTick] = useState(0)
  const [overrides, setOverrides] = useState<PriceOverride[]>([])
  const refreshingRef = useRef(false)

  const reloadOverrides = useCallback(async () => {
    const rows = await listPriceOverrides()
    setOverridesCache(rows)
    setOverrides(rows)
  }, [])

  async function refresh() {
    if (refreshingRef.current) return
    refreshingRef.current = true
    setRefreshing(true)
    try {
      await refreshPrices()
      setMeta(getPricesMeta())
      setTick((t) => t + 1)
    } catch {
      // refreshPrices never throws, but guard defensively anyway
    } finally {
      refreshingRef.current = false
      setRefreshing(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    void (async () => {
      if (cancelled) return
      await refresh()
    })()

    const id = setInterval(() => {
      void refresh()
    }, REFRESH_INTERVAL_MS)

    return () => {
      cancelled = true
      clearInterval(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Keeps the override cache in step with PouchDB: on first ready, and whenever a sync pull
  // arrives (e.g. the other phone set an override on the hub). Local writes call reloadOverrides()
  // directly instead of waiting for this — see the doc comment on reloadOverrides.
  useEffect(() => {
    if (ready) void reloadOverrides()
  }, [ready, changeTick, reloadOverrides])

  return (
    <PricesContext.Provider value={{ meta, refreshing, tick, refresh, overrides, reloadOverrides }}>
      {children}
    </PricesContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePrices() {
  const ctx = useContext(PricesContext)
  if (!ctx) throw new Error('usePrices must be used within PricesProvider')
  return ctx
}
