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
  /** Sum of holdings' cost basis (`invested`) in IDR at snapshot time. Unlike `portfolioIdr`, this
   *  moves only when real money goes into (or out of) the portfolio — not when market prices do.
   *  Optional (not backfilled by a migration): snapshots written before this field existed won't
   *  have it, and there is no sensible synthetic value to backfill a past month with — unlike
   *  `openingBalance`/`backing`/`cadence`, this is a frozen historical record, so guessing 0 would
   *  actively misreport that month's inflow. Every read site must guard its absence with `typeof
   *  ... === 'number'` (see `data/contributions.ts`) rather than assuming it's there. */
  investedIdr?: number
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
  const totals = portfolioTotals(holdings, fx, cryptoUsd)
  return {
    id: month,
    month,
    dateISO: now.toISOString(),
    netWorthIdr: netWorthIdr(accounts, holdings, txns, fx, cryptoUsd),
    cashIdr: cashOnHandIdr(accounts, txns, fx),
    portfolioIdr: totals.currentValueIdr,
    debtIdr: debtIdr(accounts, txns, fx),
    investedIdr: totals.investedIdr,
    recordedAt: Date.now(),
  }
}
