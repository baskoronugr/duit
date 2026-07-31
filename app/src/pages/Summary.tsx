import { Link } from 'react-router-dom'
import { ArrowLeft, TrendingUp, TrendingDown, Wallet, CreditCard, PiggyBank, Target, Repeat } from 'lucide-react'
import { Screen, Surface } from '../components/Screen'
import { ProgressBar } from '../components/ProgressBar'
import { BarChart } from '../components/charts/BarChart'
import { EmptyChartState } from '../components/charts/common'
import { formatAmount } from '../data/currency'
import type { Account, Transaction, Holding, BudgetCategory, Goal, Subscription } from '../data/mockData'
import type { Snapshot } from '../data/snapshots'
import { useCollection } from '../data/useCollection'
import {
  cashOnHandIdr,
  debtIdr,
  portfolioTotals,
  netWorthIdr,
  monthlySpending,
  incomeThisMonthIdr,
  budgetsWithDerivedSpent,
  liveInputs,
  accountBalance,
  goalSaved,
} from '../data/aggregates'
import { toIdr, subscriptionMonthlyIdr } from '../data/derive'
import { netWorthTrend, snapshotForMonth, percentChange } from '../data/analysis'
import { contributedThisMonthIdr } from '../data/contributions'
import { usePrices } from '../data/PricesContext'

const LIQUID_TYPES: Account['type'][] = ['bank', 'pocket', 'emoney', 'cash']
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function shortMonthLabel(monthKey: string): string {
  const m = Number(monthKey.split('-')[1])
  return MONTH_LABELS[m - 1] ?? monthKey
}

function formatFxDate(fetchedAt: number | null): string {
  if (!fetchedAt) return 'pending first sync'
  return new Date(fetchedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-6 text-[12px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
      {children}
    </div>
  )
}

function StatTile({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div className="flex-1 rounded-[16px] p-3.5" style={{ background: 'var(--surface-2)' }}>
      <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
        {label}
      </div>
      <div className="mt-1 text-[15px] font-extrabold tnum" style={{ color: color ?? 'var(--text)' }}>
        {value}
      </div>
      {sub && (
        <div className="mt-0.5 text-[10px] tnum" style={{ color: 'var(--text-3)' }}>
          {sub}
        </div>
      )}
    </div>
  )
}

export function Summary() {
  const { items: accounts } = useCollection<Account>('account')
  const { items: txns } = useCollection<Transaction>('transaction')
  const { items: holdings } = useCollection<Holding>('holding')
  const { items: budgets } = useCollection<BudgetCategory>('budget')
  const { items: goals } = useCollection<Goal>('goal')
  const { items: subscriptions } = useCollection<Subscription>('subscription')
  const { items: snapshots } = useCollection<Snapshot>('snapshot')
  const { meta } = usePrices() // subscribe so the page re-renders when live prices refresh
  const { fx, cryptoUsd } = liveInputs()

  const now = new Date()
  const y = now.getFullYear()
  const m0 = now.getMonth()
  const monthLabel = now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  const fxLabel = formatFxDate(meta.fetchedAt)

  const port = portfolioTotals(holdings, fx, cryptoUsd)
  const spend = monthlySpending(txns, budgets, fx, y, m0)
  const cashValue = cashOnHandIdr(accounts, txns, fx)
  const liabilities = debtIdr(accounts, txns, fx)
  const assets = cashValue + port.currentValueIdr
  const nwValue = netWorthIdr(accounts, holdings, txns, fx, cryptoUsd)
  const incomeValue = incomeThisMonthIdr(txns, fx, y, m0)
  const netCashFlow = incomeValue - spend.spent
  const accountsCount = accounts.filter((a) => LIQUID_TYPES.includes(a.type)).length
  const nextDue = accounts.find((a) => a.type === 'credit_card')?.dueDate ?? '—'

  // Prior-month baseline for the net-worth badge — same snapshotForMonth + percentChange pair the
  // Dashboard's hero-card badges use, so this page can never disagree with the one the user just
  // came from. `null` means no recorded snapshot for last month (fresh install, or the household
  // hasn't tracked one that far back yet) — rendered as an honest "no prior month" state, never a
  // fabricated 0%/arrow.
  const prevMonth0 = m0 === 0 ? 11 : m0 - 1
  const prevMonthYear = m0 === 0 ? y - 1 : y
  const prevMonthSnap = snapshotForMonth(snapshots, prevMonthYear, prevMonth0)
  const netWorthChangePercent = prevMonthSnap ? percentChange(nwValue, prevMonthSnap.netWorthIdr) : null
  const prevMonthLabel = new Date(prevMonthYear, prevMonth0, 1).toLocaleDateString('en-GB', { month: 'long' })

  const nwTrend = netWorthTrend(snapshots)

  const derivedBudgets = budgetsWithDerivedSpent(budgets, txns, fx, y, m0)
  const budgetTotal = derivedBudgets.reduce((s, c) => s + c.budget, 0)
  const budgetSpent = derivedBudgets.reduce((s, c) => s + c.spent, 0)
  const goalsSaved = goals.reduce((s, g) => s + goalSaved(g, goals, accounts, txns, port.currentValueIdr, fx), 0)
  const goalsTarget = goals.reduce((s, g) => s + g.target, 0)
  const goalsPercent = goalsTarget > 0 ? Math.round((goalsSaved / goalsTarget) * 100) : 0

  // Actual money that moved into goals this month — distinct from the "Net cash flow" card below
  // (income minus spending overall). Distinguishes not-tracked/zero/net-withdrawal rather than
  // collapsing them into a single number (see data/contributions.ts).
  const contributed = contributedThisMonthIdr(goals, txns, port.investedIdr, snapshots, fx, y, m0)

  const subsMonthly = subscriptions.reduce((s, x) => s + subscriptionMonthlyIdr(x, fx), 0)
  const assetLiabDenom = assets + liabilities
  const assetPct = assetLiabDenom > 0 ? (assets / assetLiabDenom) * 100 : 0
  const liabilityPct = assetLiabDenom > 0 ? (liabilities / assetLiabDenom) * 100 : 0

  return (
    <Screen>
      <div className="flex items-center justify-between">
        <Link to="/">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-full border"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
          >
            <ArrowLeft size={18} strokeWidth={2} />
          </div>
        </Link>
        <div className="text-[16px] font-extrabold">Full breakdown</div>
        <div className="w-11" />
      </div>
      <div className="mt-1 text-center text-[11.5px]" style={{ color: 'var(--text-3)' }}>
        Everything, consolidated to IDR · {monthLabel}
      </div>

      {/* Net worth composition */}
      <SectionTitle>Net worth</SectionTitle>
      <Surface className="mt-2">
        <div className="text-[28px] font-extrabold tracking-[-0.5px] tnum">{formatAmount(nwValue, 'IDR')}</div>
        {netWorthChangePercent === null ? (
          <div className="mt-1 text-[11.5px]" style={{ color: 'var(--text-3)' }}>
            No prior month recorded yet
          </div>
        ) : (
          <div
            className="mt-1 flex items-center gap-1.5 text-[11.5px]"
            style={{ color: netWorthChangePercent >= 0 ? 'var(--text-pos)' : 'var(--text-neg)' }}
          >
            {netWorthChangePercent >= 0 ? <TrendingUp size={13} strokeWidth={2.2} /> : <TrendingDown size={13} strokeWidth={2.2} />}
            {netWorthChangePercent >= 0 ? '+' : ''}
            {netWorthChangePercent.toFixed(1)}% vs {prevMonthLabel}
          </div>
        )}
        {/* asset vs liability bar */}
        <div className="mt-3 flex h-3 overflow-hidden rounded-full" style={{ background: 'var(--track)' }}>
          <div style={{ width: `${assetPct}%`, background: '#34D399' }} />
          <div style={{ width: `${liabilityPct}%`, background: '#F87171' }} />
        </div>
        <div className="mt-2 flex justify-between text-[11px]">
          <div className="flex items-center gap-1.5" style={{ color: 'var(--text-2)' }}>
            <span className="h-2 w-2 rounded-full" style={{ background: '#34D399' }} /> Assets{' '}
            <span className="font-bold tnum">{formatAmount(assets, 'IDR')}</span>
          </div>
          <div className="flex items-center gap-1.5" style={{ color: 'var(--text-2)' }}>
            <span className="h-2 w-2 rounded-full" style={{ background: '#F87171' }} /> Debts{' '}
            <span className="font-bold tnum">{formatAmount(liabilities, 'IDR')}</span>
          </div>
        </div>
        {/* trend */}
        {nwTrend.length < 2 ? (
          <div className="mt-4">
            <EmptyChartState height={90} label="Net worth trend builds up as monthly snapshots accumulate." />
          </div>
        ) : (
          <div className="mt-4">
            <BarChart
              height={90}
              data={nwTrend.map((t) => ({
                label: shortMonthLabel(t.month),
                values: [{ value: t.netWorthIdr, color: '#B44CF6' }],
              }))}
            />
          </div>
        )}
      </Surface>

      {/* This month cash flow */}
      <SectionTitle>This month</SectionTitle>
      <div className="mt-2 flex gap-2.5">
        <StatTile label="Income" value={formatAmount(incomeValue, 'IDR')} color="var(--text-pos)" />
        <StatTile label="Spending" value={formatAmount(spend.spent, 'IDR')} color="var(--text-neg)" />
        {goals.length === 0 ? (
          <StatTile label="Saved" value="—" sub="No goals yet" color="var(--text-3)" />
        ) : contributed.totalIdr > 0 ? (
          <StatTile
            label="Saved"
            value={formatAmount(contributed.totalIdr, 'IDR')}
            sub={contributed.hasUntracked ? 'excl. manual goals' : 'to goals this month'}
            color="var(--text-pos)"
          />
        ) : contributed.totalIdr < 0 ? (
          <StatTile label="Saved" value={formatAmount(contributed.totalIdr, 'IDR')} sub="net withdrawal" color="var(--text-neg)" />
        ) : (
          <StatTile
            label="Saved"
            value={formatAmount(0, 'IDR')}
            sub={contributed.hasUntracked ? 'no tracked contributions' : 'no contributions yet'}
            color="var(--text-3)"
          />
        )}
      </div>
      <Surface className="mt-2.5 flex items-center gap-3">
        <div
          className="flex h-10 w-10 items-center justify-center rounded-full"
          style={{ background: netCashFlow >= 0 ? 'rgba(52,211,153,.14)' : 'rgba(248,113,113,.14)', color: netCashFlow >= 0 ? '#34D399' : '#F87171' }}
        >
          {netCashFlow >= 0 ? <TrendingUp size={18} /> : <TrendingDown size={18} />}
        </div>
        <div className="flex-1">
          <div className="text-[12.5px] font-bold">Net cash flow</div>
          <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
            income − spending this month
          </div>
        </div>
        <div className="text-[15px] font-extrabold tnum" style={{ color: netCashFlow >= 0 ? 'var(--text-pos)' : 'var(--text-neg)' }}>
          {netCashFlow >= 0 ? '+' : ''}
          {formatAmount(netCashFlow, 'IDR')}
        </div>
      </Surface>

      {/* Where money is */}
      <SectionTitle>Where the money is</SectionTitle>
      <Surface className="mt-2 !px-[18px] !py-1">
        <BreakdownRow icon={Wallet} color="#34D399" label="Cash & accounts" sub={`${accountsCount} accounts`} value={formatAmount(cashValue, 'IDR')} />
        <BreakdownRow
          icon={TrendingUp}
          color="#F6A93B"
          label="Investments"
          sub={`${port.gainIdr >= 0 ? '+' : ''}${formatAmount(port.gainIdr, 'IDR')} (${port.gainPercent >= 0 ? '+' : ''}${port.gainPercent.toFixed(1)}%)`}
          subColor={port.gainIdr >= 0 ? 'var(--text-pos)' : 'var(--text-neg)'}
          value={formatAmount(port.currentValueIdr, 'IDR')}
        />
        <BreakdownRow icon={CreditCard} color="#F87171" label="Credit card debt" sub={`due ${nextDue}`} value={`−${formatAmount(liabilities, 'IDR')}`} valueColor="var(--text-neg)" last />
      </Surface>

      {/* Budget adherence */}
      <SectionTitle>Budget adherence</SectionTitle>
      <Surface className="mt-2">
        <div className="flex items-baseline justify-between">
          <div className="text-[13px] font-bold tnum">{formatAmount(budgetSpent, 'IDR')}</div>
          <div className="text-[11px] tnum" style={{ color: 'var(--text-3)' }}>
            of {formatAmount(budgetTotal, 'IDR')}
          </div>
        </div>
        <div className="mt-2">
          <ProgressBar percent={budgetTotal > 0 ? (budgetSpent / budgetTotal) * 100 : 0} color="#B44CF6" height={8} />
        </div>
        <div className="mt-3 flex flex-col gap-2">
          {derivedBudgets.slice(0, 4).map((c) => {
            const pct = c.budget > 0 ? Math.round((c.spent / c.budget) * 100) : 0
            const col = pct >= 100 ? '#F87171' : pct >= 80 ? '#F59E0B' : '#34D399'
            const textCol = pct >= 100 ? 'var(--text-neg)' : pct >= 80 ? '#F59E0B' : 'var(--text-pos)'
            return (
              <div key={c.id} className="flex items-center gap-2 text-[11.5px]">
                <div className="w-[70px] shrink-0" style={{ color: 'var(--text-2)' }}>{c.name}</div>
                <div className="flex-1"><ProgressBar percent={pct} color={col} height={5} /></div>
                <div className="w-9 text-right font-bold tnum" style={{ color: textCol }}>{pct}%</div>
              </div>
            )
          })}
        </div>
        <Link to="/budgets" className="mt-3 block text-[11.5px] font-semibold" style={{ color: 'var(--accent-link)' }}>
          All budgets →
        </Link>
      </Surface>

      {/* Goals + subs */}
      <SectionTitle>Goals &amp; commitments</SectionTitle>
      <div className="mt-2 flex gap-2.5">
        <Surface className="flex-1 !p-4">
          <Target size={18} color="#2DD4BF" />
          <div className="mt-2 text-[10.5px]" style={{ color: 'var(--text-3)' }}>Goals saved</div>
          {goals.length === 0 ? (
            <div className="mt-1 text-[13px] font-bold" style={{ color: 'var(--text-3)' }}>No goals yet</div>
          ) : (
            <>
              <div className="text-[15px] font-extrabold tnum">{formatAmount(goalsSaved, 'IDR')}</div>
              <div className="mt-1 text-[10px] tnum" style={{ color: 'var(--text-3)' }}>
                of {formatAmount(goalsTarget, 'IDR')} · {goalsPercent}%
              </div>
            </>
          )}
        </Surface>
        <Surface className="flex-1 !p-4">
          <Repeat size={18} color="#FB923C" />
          <div className="mt-2 text-[10.5px]" style={{ color: 'var(--text-3)' }}>Subscriptions (avg)</div>
          <div className="text-[15px] font-extrabold tnum">≈ {formatAmount(Math.round(subsMonthly), 'IDR')}</div>
          <div className="mt-1 text-[10px] tnum" style={{ color: 'var(--text-3)' }}>
            /mo · {subscriptions.length} active
          </div>
        </Surface>
      </div>

      {/* Owner split */}
      <SectionTitle>By owner</SectionTitle>
      <Surface className="mt-2 !px-[18px] !py-1">
        {(['Bas', 'Tere'] as const).map((o, i, arr) => {
          const bal = accounts.filter((a) => a.owner === o && a.type !== 'credit_card').reduce((s, a) => s + toIdr(accountBalance(a, txns), a.currency, fx), 0)
          return (
            <BreakdownRow
              key={o}
              icon={PiggyBank}
              color={o === 'Bas' ? '#B44CF6' : '#F472B6'}
              label={o}
              sub="cash across accounts"
              value={`≈ ${formatAmount(Math.round(bal), 'IDR')}`}
              last={i === arr.length - 1}
            />
          )
        })}
      </Surface>

      <div className="mt-6 text-center text-[10.5px]" style={{ color: 'var(--text-3)' }}>
        FX rates as of {fxLabel}
      </div>
    </Screen>
  )
}

function BreakdownRow({
  icon: Icon,
  color,
  label,
  sub,
  subColor,
  value,
  valueColor,
  last,
}: {
  icon: typeof Wallet
  color: string
  label: string
  sub: string
  subColor?: string
  value: string
  valueColor?: string
  last?: boolean
}) {
  return (
    <div
      className="flex items-center gap-3 py-3"
      style={!last ? { borderBottom: '1px solid var(--border)' } : undefined}
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: `${color}24`, color }}>
        <Icon size={18} strokeWidth={1.8} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold">{label}</div>
        <div className="text-[11px]" style={{ color: subColor ?? 'var(--text-3)' }}>{sub}</div>
      </div>
      <div className="text-[13.5px] font-bold tnum" style={{ color: valueColor ?? 'var(--text)' }}>{value}</div>
    </div>
  )
}
