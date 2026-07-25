import { useMonthlySnapshot } from '../data/useMonthlySnapshot'

/** Invisible mount point for `useMonthlySnapshot` — must live inside SyncProvider + PricesProvider. */
export function SnapshotRecorder() {
  useMonthlySnapshot()
  return null
}
