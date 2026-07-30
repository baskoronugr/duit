import type { Goal, Transaction } from './mockData'
import { inMonth, toIdr } from './derive'
import type { Snapshot } from './snapshots'
import type { FxToIdr } from './prices'

/**
 * A goal's ACTUAL contribution this month — as opposed to `savingsPlan`'s planned figure, which
 * is just the savings pot re-split by weight and says nothing about what really moved.
 *
 * `not-tracked` means "genuinely unmeasurable", never "zero" — a manual-backed goal has no
 * transaction trail, so reporting 0 would claim knowledge we don't have.
 */
export type GoalContribution = { kind: 'tracked'; amountIdr: number } | { kind: 'not-tracked' }

function previousMonthKey(year: number, month0: number): string {
  const d = new Date(year, month0 - 1, 1)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

/**
 * The month's real portfolio inflow: the increase in the portfolio's cost basis (`invested`)
 * since last month's recorded snapshot, floored at 0. Unlike current market value, `invested`
 * only moves when the user records new money going in (or a sale reduces cost basis) — so a
 * price rally can never masquerade as a contribution here.
 *
 * Returns 0 (not an error) when there's no prior-month snapshot to compare against — either
 * because snapshot tracking hasn't reached back that far yet, or the prior snapshot predates the
 * `investedIdr` field. Both are real "we don't have a baseline yet" situations, not knowledge that
 * nothing was contributed; callers who need to distinguish that should check for a prior snapshot
 * themselves.
 *
 * `currentInvestedIdr` is always the caller's LIVE, present-moment cost basis (the caller's own
 * `portfolioTotals(...).investedIdr`, computed from today's holdings and prices) — there is no
 * historical holdings snapshot this function can reconstruct a past month's figure from. So
 * (year, month0) may only ever be the actual current month; `now` (defaults to the real clock,
 * injectable for tests) is the reference for what "actual current month" means. Asking for any
 * other month throws instead of silently comparing today's total against the wrong month's
 * baseline and calling the result that month's inflow.
 */
export function portfolioInflowIdr(
  currentInvestedIdr: number,
  snapshots: Snapshot[],
  year: number,
  month0: number,
  now: Date = new Date()
): number {
  if (year !== now.getFullYear() || month0 !== now.getMonth()) {
    throw new Error(
      `portfolioInflowIdr can only answer for the current month — asked for ${year}-${month0 + 1}, but currentInvestedIdr is only ever today's (${now.getFullYear()}-${now.getMonth() + 1}) live figure.`
    )
  }
  const priorMonth = previousMonthKey(year, month0)
  const prior = snapshots.find((s) => s.month === priorMonth)
  if (!prior || typeof prior.investedIdr !== 'number') return 0
  return Math.max(0, currentInvestedIdr - prior.investedIdr)
}

/**
 * A goal's actual contribution for (year, month0), derived per its exclusive backing kind:
 * - manual: no transaction trail exists -> `not-tracked`.
 * - pocket: net of transfers into minus out of the goal's pocket account during the month
 *   (a withdrawal offsets a deposit in the same month rather than being ignored).
 * - portfolio: the goal's weighted share of `portfolioInflowIdr`, weighted against only the
 *   other portfolio-backed goals (0 if that denominator is 0) — mirrors `goalSaved`'s weighting.
 *
 * `currentInvestedIdr` is the caller-computed `portfolioTotals(...).investedIdr` (already needed
 * for `goalSaved`'s portfolio-value split), so this module never touches holdings/prices directly.
 * Pocket matching is by account id straight off the transaction legs, so no `Account[]` lookup
 * is needed either — only the id set on the goal matters.
 *
 * `now` is forwarded to `portfolioInflowIdr` unchanged (see its doc) — it only matters for
 * portfolio-backed goals, and only exists so tests can pin "the actual current month" without
 * depending on the real wall clock; real callers (Goals.tsx) never pass it.
 */
export function goalContribution(
  goal: Goal,
  goals: Goal[],
  txns: Transaction[],
  currentInvestedIdr: number,
  snapshots: Snapshot[],
  fx: FxToIdr,
  year: number,
  month0: number,
  now: Date = new Date()
): GoalContribution {
  if (goal.backing === 'manual') return { kind: 'not-tracked' }

  if (goal.backing === 'pocket') {
    if (!goal.pocketAccountId) return { kind: 'tracked', amountIdr: 0 }
    let amountIdr = 0
    for (const t of txns) {
      if (t.type !== 'transfer' || !inMonth(t.date, year, month0)) continue
      if (t.toAccountId === goal.pocketAccountId) amountIdr += toIdr(t.amount, t.currency, fx)
      if (t.accountId === goal.pocketAccountId) amountIdr -= toIdr(t.amount, t.currency, fx)
    }
    return { kind: 'tracked', amountIdr }
  }

  // portfolio
  const denom = goals.filter((g) => g.backing === 'portfolio').reduce((sum, g) => sum + g.weight, 0)
  if (denom <= 0) return { kind: 'tracked', amountIdr: 0 }
  const inflow = portfolioInflowIdr(currentInvestedIdr, snapshots, year, month0, now)
  return { kind: 'tracked', amountIdr: (goal.weight / denom) * inflow }
}

/**
 * True when `actualIdr` trails `plannedIdr` by more than 10% — a meaningful shortfall, not
 * FX-rounding noise. Shared by the aggregate "behind plan" callout and the per-goal contribution
 * colour so both apply the same tolerance instead of the per-goal row shouting red over a
 * one-rupiah rounding difference.
 *
 * A negative `actualIdr` (a net withdrawal month) always trips this: the gap then exceeds
 * `plannedIdr` outright, which is correctly "meaningful".
 */
export function isMeaningfullyBehindPlan(plannedIdr: number, actualIdr: number): boolean {
  return plannedIdr > 0 && plannedIdr - actualIdr > plannedIdr * 0.1
}

/**
 * True when a goal's contribution is measurable from real data — false only for `manual` backing,
 * which has no transaction trail (see `goalContribution`). Exposed so a caller building a
 * "planned" figure to compare against `contributedThisMonthIdr`'s `totalIdr` can restrict the plan
 * to the same set of goals the actual figure can measure (see `trackedSavingsPlanIdr`, I8).
 */
export function isContributionTracked(goal: Pick<Goal, 'backing'>): boolean {
  return goal.backing !== 'manual'
}

/**
 * The portion of a monthly savings plan that covers only tracked (non-manual) goals — the same
 * subset `contributedThisMonthIdr`'s `totalIdr` can measure. Compare this, not the full plan
 * total, against `totalIdr` when deciding whether a household is "behind plan": comparing the FULL
 * plan (every goal, including untrackable manual ones) against a necessarily-partial actual figure
 * reports a permanent false shortfall equal to the manual goals' planned share, even when every
 * trackable goal is fully funded (see I8).
 *
 * `plannedByGoalId` is the caller's own goalId -> monthly-planned-IDR map (e.g. built from
 * `savingsPlan(...)`), so this stays a pure re-aggregation with no knowledge of how the plan itself
 * is computed.
 */
export function trackedSavingsPlanIdr(goals: Goal[], plannedByGoalId: Map<string, number>): number {
  return goals.filter(isContributionTracked).reduce((sum, g) => sum + (plannedByGoalId.get(g.id) ?? 0), 0)
}

export interface ContributedTotal {
  totalIdr: number
  /** True when at least one goal's contribution is unmeasurable (manual backing) — `totalIdr`
   *  excludes it rather than silently treating "unknown" as 0. */
  hasUntracked: boolean
}

/** Sums `goalContribution` across every goal for (year, month0). See `goalContribution` for the
 *  per-kind rules; `now` is forwarded unchanged (see `portfolioInflowIdr`'s doc). */
export function contributedThisMonthIdr(
  goals: Goal[],
  txns: Transaction[],
  currentInvestedIdr: number,
  snapshots: Snapshot[],
  fx: FxToIdr,
  year: number,
  month0: number,
  now: Date = new Date()
): ContributedTotal {
  let totalIdr = 0
  let hasUntracked = false
  for (const g of goals) {
    const c = goalContribution(g, goals, txns, currentInvestedIdr, snapshots, fx, year, month0, now)
    if (c.kind === 'not-tracked') hasUntracked = true
    else totalIdr += c.amountIdr
  }
  return { totalIdr, hasUntracked }
}
