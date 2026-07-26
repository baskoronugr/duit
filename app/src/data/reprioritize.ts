/**
 * Rebalance-suggestion heuristic for the `/reprioritize` screen. This is a plain, deterministic
 * function over the real `goal` collection — not an AI call. The Gemini-backed "Claude suggests a
 * rebalance" trigger described on that screen is blocked on an API key (see task brief); this is
 * the honest, real-data stand-in: it looks at which goal is furthest behind (via its own
 * `statusText`, e.g. "2 months behind") and which on-track goal has the most weight to spare, and
 * proposes shifting a few points of weight between them.
 */
import type { Goal } from './mockData'

export interface RebalanceSuggestion {
  behindGoal: Goal
  sourceGoal: Goal
  shiftPct: number
  behindNewWeight: number
  sourceNewWeight: number
}

/** Parses the leading month count out of a statusText like "2 months behind". 0 if not present. */
export function monthsBehind(statusText: string): number {
  const m = /^(\d+)\s*month/i.exec(statusText.trim())
  return m ? Number(m[1]) : 0
}

const MAX_SHIFT_PCT = 5
/** Never propose leaving the source goal below this weight. */
const MIN_SOURCE_WEIGHT_AFTER = 5

/**
 * Picks the goal furthest behind (by parsed `statusText` month count) and the on-track goal with
 * the most weight to give up, and proposes shifting up to `MAX_SHIFT_PCT` points between them.
 * Returns `null` when there's nothing to suggest: no goal is behind, or no on-track goal has
 * enough weight to spare without dropping below `MIN_SOURCE_WEIGHT_AFTER`.
 */
export function suggestRebalance(goals: Goal[]): RebalanceSuggestion | null {
  const behind = goals.filter((g) => g.status === 'behind')
  if (behind.length === 0) return null

  const behindGoal = behind.reduce((worst, g) => (monthsBehind(g.statusText) > monthsBehind(worst.statusText) ? g : worst))

  const candidates = goals.filter((g) => g.id !== behindGoal.id && g.status === 'on-track')
  if (candidates.length === 0) return null

  const sourceGoal = candidates.reduce((best, g) => (g.weight > best.weight ? g : best))
  const shiftPct = Math.min(MAX_SHIFT_PCT, sourceGoal.weight - MIN_SOURCE_WEIGHT_AFTER)
  if (shiftPct <= 0) return null

  return {
    behindGoal,
    sourceGoal,
    shiftPct,
    behindNewWeight: behindGoal.weight + shiftPct,
    sourceNewWeight: sourceGoal.weight - shiftPct,
  }
}
