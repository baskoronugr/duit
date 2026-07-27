import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, PiggyBank } from 'lucide-react'
import { Screen, Surface } from '../components/Screen'
import { DonutRing } from '../components/DonutRing'
import { formatAmount } from '../data/currency'
import { useCollection } from '../data/useCollection'
import { goalSaved, incomeThisMonthIdr, liveInputs, portfolioTotals, savingsPlan } from '../data/aggregates'
import {
  contributedThisMonthIdr,
  goalContribution,
  isMeaningfullyBehindPlan,
  trackedSavingsPlanIdr,
  type GoalContribution,
} from '../data/contributions'
import { usePrices } from '../data/PricesContext'
import type { Account, Goal, Holding, Transaction } from '../data/mockData'
import type { Snapshot } from '../data/snapshots'

const SPLIT_COLORS = ['#B44CF6', '#F6CE45', '#2DD4BF', '#F472B6', '#60A5FA']
const DEFAULT_RATE = 20

const BACKING_LABEL: Record<Goal['backing'], string> = {
  pocket: 'Pocket',
  portfolio: 'Portfolio',
  manual: 'Manual',
}

export function Goals() {
  const navigate = useNavigate()
  const { items: goals } = useCollection<Goal>('goal')
  const { items: accounts } = useCollection<Account>('account')
  const { items: txns } = useCollection<Transaction>('transaction')
  const { items: holdings } = useCollection<Holding>('holding')
  const { items: snapshots } = useCollection<Snapshot>('snapshot')
  usePrices() // subscribe so the page re-renders when live prices refresh
  const { fx, cryptoUsd } = liveInputs()
  const now = new Date()
  const y = now.getFullYear()
  const m0 = now.getMonth()
  const portfolio = portfolioTotals(holdings, fx, cryptoUsd)
  const savedFor = (g: Goal) => goalSaved(g, goals, accounts, txns, portfolio.currentValueIdr, fx)
  const contributionFor = (g: Goal): GoalContribution =>
    goalContribution(g, goals, txns, portfolio.investedIdr, snapshots, fx, y, m0)
  const incomeIdr = incomeThisMonthIdr(txns, fx, y, m0)

  const totalWeight = goals.reduce((s, g) => s + g.weight, 0)
  const plannedByGoalId = new Map(savingsPlan(goals, incomeIdr, DEFAULT_RATE).map((t) => [t.goalId, t.monthlyTarget]))
  const savingPerMonth = [...plannedByGoalId.values()].reduce((sum, v) => sum + v, 0)
  const contributedThisMonth = contributedThisMonthIdr(goals, txns, portfolio.investedIdr, snapshots, fx, y, m0)
  // Compare like with like (I8): contributedThisMonth.totalIdr excludes manual-backed goals (no
  // transaction trail to measure them by), so the plan side of the "behind plan?" check must
  // exclude the same goals — otherwise a manual goal's planned share reads as a permanent,
  // unfixable shortfall even when every trackable goal is fully funded.
  const trackedSavingPerMonth = trackedSavingsPlanIdr(goals, plannedByGoalId)
  // "Meaningfully" trailing plan — a >10% shortfall, not FX-rounding noise — before we call it out.
  const savingsGap = trackedSavingPerMonth - contributedThisMonth.totalIdr
  const hasMeaningfulGap = isMeaningfullyBehindPlan(trackedSavingPerMonth, contributedThisMonth.totalIdr)
  const netWithdrawalThisMonth = contributedThisMonth.totalIdr < 0

  return (
    <Screen>
      <div className="flex items-center justify-between">
        <div className="text-[18px] font-extrabold">Goals</div>
        <Link
          to="/add/goal"
          className="flex items-center gap-1.5 rounded-full px-3.5 py-2.5 text-xs font-bold"
          style={{ background: 'var(--nav-pill)', color: 'var(--nav-pill-ink)' }}
        >
          <Plus size={14} strokeWidth={2.4} /> New goal
        </Link>
      </div>

      <SavingsSuggestion incomeIdr={incomeIdr} currentlySaving={savingPerMonth} />

      {goals.length > 0 && (
        <Surface className="mt-4">
          <div className="flex items-baseline justify-between">
            <div className="text-xs" style={{ color: 'var(--text-3)' }}>
              Saving per month <span style={{ opacity: 0.7 }}>· planned</span>
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
              split by weight
            </div>
          </div>
          <div className="mt-1 text-2xl font-extrabold tnum">{formatAmount(savingPerMonth, 'IDR')}</div>

          <div className="mt-3.5 border-t pt-3.5" style={{ borderColor: 'var(--border)' }}>
            <div className="text-xs" style={{ color: 'var(--text-3)' }}>
              Contributed this month <span style={{ opacity: 0.7 }}>· actual</span>
            </div>
            {contributedThisMonth.totalIdr > 0 ? (
              <div
                className="mt-1 text-2xl font-extrabold tnum"
                style={{ color: hasMeaningfulGap ? 'var(--text-neg)' : 'var(--text-pos)' }}
              >
                {formatAmount(contributedThisMonth.totalIdr, 'IDR')}
              </div>
            ) : netWithdrawalThisMonth ? (
              <div className="mt-1 text-2xl font-extrabold tnum" style={{ color: 'var(--text-neg)' }}>
                Withdrew {formatAmount(Math.abs(contributedThisMonth.totalIdr), 'IDR')}
              </div>
            ) : (
              <div className="mt-1 text-[15px] font-bold" style={{ color: 'var(--text-3)' }}>
                No contributions recorded this month
              </div>
            )}
            {contributedThisMonth.hasUntracked && (
              <div className="mt-1 text-[10.5px]" style={{ color: 'var(--text-3)' }}>
                Excludes manually-tracked goals — no transaction trail to measure them by.
              </div>
            )}
            {hasMeaningfulGap && (
              <div
                className="mt-2.5 rounded-[14px] px-3 py-2 text-[11.5px] font-semibold tnum"
                style={{ background: 'rgba(245,158,11,.14)', color: '#F59E0B' }}
              >
                {netWithdrawalThisMonth
                  ? `${formatAmount(savingsGap, 'IDR')} behind plan this month — includes a net withdrawal of ${formatAmount(Math.abs(contributedThisMonth.totalIdr), 'IDR')}`
                  : `${formatAmount(savingsGap, 'IDR')} behind plan this month`}
              </div>
            )}
          </div>

          <div className="mt-3.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
            {goals.map((g, i) => (
              <div key={g.id} style={{ width: `${g.weight}%`, background: SPLIT_COLORS[i % SPLIT_COLORS.length] }} />
            ))}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-3.5 text-[10.5px]" style={{ color: 'var(--text-3)' }}>
            {goals.map((g, i) => (
              <div key={g.id} className="flex items-center gap-1.5">
                <div className="h-[7px] w-[7px] rounded-full" style={{ background: SPLIT_COLORS[i % SPLIT_COLORS.length] }} />
                {g.name} {g.weight}%
              </div>
            ))}
          </div>
        </Surface>
      )}

      {goals.map((g) => {
        const saved = savedFor(g)
        const percent = g.target > 0 ? Math.round((saved / g.target) * 100) : 0
        const planned = plannedByGoalId.get(g.id) ?? 0
        const contribution = contributionFor(g)
        return (
          <Surface
            className="mt-3.5 cursor-pointer"
            key={g.id}
            onClick={() => navigate(`/goals/${g.id}/edit`)}
          >
            <div className="flex items-center gap-3.5">
              <DonutRing percent={percent} color={g.color} size={72} stroke={8} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <div className="text-[15px] font-extrabold">{g.name}</div>
                  <div
                    className="rounded-full px-2.5 py-0.5 text-[10.5px] font-bold tnum"
                    style={{ background: 'rgba(180,76,246,.16)', color: 'var(--accent-link)' }}
                  >
                    {g.weight}%
                  </div>
                  <div
                    className="rounded-full px-2.5 py-0.5 text-[10.5px] font-bold"
                    style={{ background: 'var(--track)', color: 'var(--text-3)' }}
                  >
                    {BACKING_LABEL[g.backing]}
                  </div>
                </div>
                <div className="mt-1.5 text-xs tnum" style={{ color: 'var(--text-2)' }}>
                  {formatAmount(saved, g.currency)}{' '}
                  <span style={{ color: 'var(--text-3)' }}>of {formatAmount(g.target, g.currency)}</span>
                </div>
                <div className="mt-1 text-[10.5px] tnum" style={{ color: 'var(--text-3)' }}>
                  Planned {formatAmount(planned, 'IDR')} ·{' '}
                  {contribution.kind === 'not-tracked' ? (
                    'not tracked'
                  ) : contribution.amountIdr > 0 ? (
                    <span
                      style={{
                        color: isMeaningfullyBehindPlan(planned, contribution.amountIdr) ? 'var(--text-neg)' : 'var(--text-pos)',
                      }}
                    >
                      actual {formatAmount(contribution.amountIdr, 'IDR')}
                    </span>
                  ) : contribution.amountIdr < 0 ? (
                    <span style={{ color: 'var(--text-neg)' }}>withdrew {formatAmount(Math.abs(contribution.amountIdr), 'IDR')}</span>
                  ) : (
                    'no contributions yet'
                  )}
                </div>
                <div
                  className="mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[10.5px] font-bold"
                  style={{
                    background: g.status === 'on-track' ? 'rgba(52,211,153,.14)' : 'rgba(245,158,11,.14)',
                    color: g.status === 'on-track' ? '#34D399' : '#F59E0B',
                  }}
                >
                  {g.statusText} · {g.owner}
                </div>
              </div>
            </div>
          </Surface>
        )
      })}

      {goals.length > 0 && (
        <div
          className="mt-3.5 flex items-center gap-3 rounded-[18px] border px-4 py-3.5"
          style={{ background: 'var(--surface)', borderColor: totalWeight === 100 ? 'rgba(52,211,153,.3)' : 'rgba(245,158,11,.3)' }}
        >
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold tnum"
            style={{
              background: totalWeight === 100 ? 'rgba(52,211,153,.14)' : 'rgba(245,158,11,.14)',
              color: totalWeight === 100 ? '#34D399' : '#F59E0B',
            }}
          >
            {totalWeight}
          </div>
          <div>
            <div className="text-[12.5px] font-bold">Goal weights total {totalWeight}%</div>
            <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
              {totalWeight === 100 ? 'every saved rupiah has a destination' : 'adjust weights to reach 100%'}
            </div>
          </div>
        </div>
      )}
    </Screen>
  )
}

function SavingsSuggestion({ incomeIdr, currentlySaving }: { incomeIdr: number; currentlySaving: number }) {
  const [rate, setRate] = useState(DEFAULT_RATE)
  const suggested = Math.round((incomeIdr * rate) / 100)
  const gap = suggested - currentlySaving

  return (
    <div className="mt-4 rounded-[24px] p-[18px]" style={{ background: 'linear-gradient(140deg,#2DD4BF,#0EA5A0)' }}>
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20">
          <PiggyBank size={18} strokeWidth={2} color="#fff" />
        </div>
        <div className="flex-1">
          <div className="text-[13.5px] font-extrabold text-white">Suggested savings</div>
          <div className="text-[11px] text-white/80">based on {formatAmount(incomeIdr, 'IDR')} income</div>
        </div>
        <div className="rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-bold text-white tnum">{rate}%</div>
      </div>

      <div className="mt-3 text-[28px] font-extrabold tnum text-white">
        {formatAmount(suggested, 'IDR')}
        <span className="text-[13px] font-semibold text-white/75"> /mo</span>
      </div>

      <input
        type="range"
        min={5}
        max={40}
        value={rate}
        onChange={(e) => setRate(Number(e.target.value))}
        className="mt-3 w-full accent-white"
      />
      <div className="mt-1 flex justify-between text-[10px] text-white/70">
        <span>5%</span>
        <span>20% recommended</span>
        <span>40%</span>
      </div>

      <div className="mt-3 rounded-[14px] bg-black/15 p-3 text-[11.5px] text-white/90">
        {gap > 0 ? (
          <>
            Your plan saves {formatAmount(currentlySaving, 'IDR')}/mo — <b>{formatAmount(gap, 'IDR')} short</b> of
            this target.
          </>
        ) : (
          <>Your plan already saves {formatAmount(currentlySaving, 'IDR')}/mo — ahead of this target. Nice.</>
        )}
      </div>
    </div>
  )
}
