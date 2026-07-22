import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { refreshPrices, getPricesMeta } from './prices'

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
}

const PricesContext = createContext<PricesContextValue | undefined>(undefined)

/** 30 minutes */
const REFRESH_INTERVAL_MS = 30 * 60 * 1000

export function PricesProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<PricesMeta>(() => getPricesMeta())
  const [refreshing, setRefreshing] = useState(false)
  const [tick, setTick] = useState(0)
  const refreshingRef = useRef(false)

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

  return (
    <PricesContext.Provider value={{ meta, refreshing, tick, refresh }}>{children}</PricesContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePrices() {
  const ctx = useContext(PricesContext)
  if (!ctx) throw new Error('usePrices must be used within PricesProvider')
  return ctx
}
