import type { Account, Transaction, Holding } from './mockData'
import { netWorthIdr, cashOnHandIdr, debtIdr, portfolioTotals } from './aggregates'
import type { FxToIdr } from './prices'

/**
 * One upserted-per-month record of the four headline figures, so net-worth/portfolio trend
 * charts can accumulate over time. `id === month` (`YYYY-MM`): writing again in the same
 * calendar month overwrites the existing doc instead of creating a new one; past months are
 * never touched once the calendar moves on.
 */
export interface Snapshot {
  id: string
  month: string
  dateISO: string
  netWorthIdr: number
  cashIdr: number
  portfolioIdr: number
  debtIdr: number
  recordedAt: number
}

function monthKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

/** Pure compute — derives the current-month snapshot from the existing aggregates. */
export function computeSnapshot(
  accounts: Account[],
  holdings: Holding[],
  txns: Transaction[],
  fx: FxToIdr,
  cryptoUsd: (coinId: string) => number | undefined,
  now: Date = new Date()
): Snapshot {
  const month = monthKey(now)
  return {
    id: month,
    month,
    dateISO: now.toISOString(),
    netWorthIdr: netWorthIdr(accounts, holdings, txns, fx, cryptoUsd),
    cashIdr: cashOnHandIdr(accounts, txns, fx),
    portfolioIdr: portfolioTotals(holdings, fx, cryptoUsd).currentValueIdr,
    debtIdr: debtIdr(accounts, txns, fx),
    recordedAt: Date.now(),
  }
}
