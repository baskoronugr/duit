import { useEffect, useRef } from 'react'
import { useCollection } from './useCollection'
import { usePrices } from './PricesContext'
import { liveInputs } from './aggregates'
import { computeSnapshot } from './snapshots'
import { putSnapshot } from './db'
import type { Account, Transaction, Holding } from './mockData'

/**
 * Records the current-month snapshot (net worth / cash / portfolio / debt) whenever the
 * underlying collections or live prices settle, upserting by `YYYY-MM` so the current month
 * stays fresh while past months are never rewritten (see A1 spec).
 *
 * Loop guard: a ref remembers the fingerprint of the last snapshot actually written. Every
 * relevant re-render (collections reload, price tick) recomputes the snapshot, but we only
 * call `putSnapshot` when the computed figures differ from what's already stored — so a
 * steady-state app (no data/price changes) performs at most one write per calendar month
 * rather than looping or writing on every render/StrictMode double-invoke.
 *
 * Never throws: `putSnapshot` failures are caught and logged so a DB hiccup here can't block
 * the UI.
 */
export function useMonthlySnapshot() {
  const { items: accounts, loading: loadingAccounts } = useCollection<Account>('account')
  const { items: holdings, loading: loadingHoldings } = useCollection<Holding>('holding')
  const { items: txns, loading: loadingTxns } = useCollection<Transaction>('transaction')
  const { tick } = usePrices()
  const lastWritten = useRef<string | null>(null)

  useEffect(() => {
    if (loadingAccounts || loadingHoldings || loadingTxns) return
    if (accounts.length === 0 && holdings.length === 0 && txns.length === 0) return

    try {
      const { fx, cryptoUsd } = liveInputs()
      const snapshot = computeSnapshot(accounts, holdings, txns, fx, cryptoUsd)
      const fingerprint = `${snapshot.id}:${snapshot.netWorthIdr}:${snapshot.cashIdr}:${snapshot.portfolioIdr}:${snapshot.investedIdr}:${snapshot.debtIdr}`
      if (fingerprint === lastWritten.current) return
      lastWritten.current = fingerprint

      putSnapshot(snapshot).catch((err) => {
        console.error('useMonthlySnapshot: failed to save snapshot', err)
        lastWritten.current = null
      })
    } catch (err) {
      console.error('useMonthlySnapshot: failed to compute snapshot', err)
    }
    // tick (from PricesContext) is included so this re-runs once live fx/crypto prices settle
    // after mount, producing an accurate snapshot instead of freezing on pre-fetch prices.
  }, [accounts, holdings, txns, loadingAccounts, loadingHoldings, loadingTxns, tick])
}
