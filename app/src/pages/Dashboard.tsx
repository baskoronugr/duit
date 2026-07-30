import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Camera, Repeat, MoreHorizontal, ShoppingCart, Coffee, Car, Zap, Home, Heart, TrendingUp, Wallet, Landmark, CreditCard, BarChart3 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Screen, Surface } from '../components/Screen'
import { ProfileHeader } from '../components/ProfileHeader'
import { OwnerFilter, type Owner } from '../components/OwnerFilter'
import { Carousel } from '../components/Carousel'
import { GradientProgressBar, ProgressBar } from '../components/ProgressBar'
import { DonutRing } from '../components/DonutRing'
import { CategoryIcon } from '../components/CategoryIcon'
import { SharedBadge } from '../components/SharedBadge'
import { formatAmount } from '../data/currency'
import { useProfile } from '../theme/ProfileContext'
import { useCollection } from '../data/useCollection'
import {
  type Account,
  type Transaction,
  type Holding,
  type BudgetCategory,
  type Goal,
  type Subscription,
} from '../data/mockData'
import {
  cashOnHandIdr,
  debtIdr,
  portfolioTotals,
  netWorthIdr,
  monthlySpending,
  budgetsWithDerivedSpent,
  liveInputs,
  accountBalance,
  goalSaved,
  creditCardUsage,
  type MonthlySpending,
} from '../data/aggregates'
import type { FxToIdr } from '../data/prices'
import { usePrices } from '../data/PricesContext'
import { matchesOwner, toIdr } from '../data/derive'
import { cashFlowSankey, spendingTrend, snapshotForMonth, percentChange } from '../data/analysis'
import { SankeyChart } from '../components/charts/SankeyChart'
import type { Snapshot } from '../data/snapshots'

const LIQUID_TYPES: Account['type'][] = ['bank', 'pocket', 'emoney', 'cash']

const BUDGET_ICON: Record<string, LucideIcon> = {
  'shopping-cart': ShoppingCart,
  utensils: Coffee,
  car: Car,
  repeat: Zap,
  home: Home,
  'heart-pulse': Heart,
  'more-horizontal': MoreHorizontal,
}

interface AtRiskItem {
  id: string
  name: string
  percent: number
  color: string
  icon: LucideIcon
  overAmountIdr: number
}

function formatFxDate(fetchedAt: number | null): string {
  if (!fetchedAt) return 'pending first sync'
  return new Date(fetchedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Hero-card change badge text. `percent` is null when there's no prior-month snapshot to
 *  compare against (fresh install, or the household hasn't tracked a full prior month yet) — in
 *  that case we show an honest "no prior month" state instead of fabricating 0% or an arrow. */
function changeBadge(percent: number | null, monthLabel: string): string {
  if (percent === null) return 'No prior month'
  const arrow = percent >= 0 ? '↑' : '↓'
  return `${arrow} ${Math.abs(percent).toFixed(1)}% vs ${monthLabel}`
}

function Hidden({ children, revealed }: { children: React.ReactNode; revealed: boolean }) {
  return (
    <span
      style={{
        filter: revealed ? 'none' : 'blur(9px)',
        transition: 'filter .2s',
        userSelect: revealed ? 'auto' : 'none',
      }}
    >
      {children}
    </span>
  )
}

const quickActions = [
  { label: 'Add', icon: Plus, to: '/add', hero: true },
  { label: 'Scan', icon: Camera, to: '/receipt-scan' },
  { label: 'Transfer', icon: Repeat, to: '/add/transfer' },
  { label: 'More', icon: MoreHorizontal, to: '/more' },
]

export function Dashboard() {
  const [owner, setOwner] = useState<Owner>('All')
  const [revealed, setRevealed] = useState(false)

  const { items: accounts } = useCollection<Account>('account')
  const { items: txns } = useCollection<Transaction>('transaction')
  const { items: holdings } = useCollection<Holding>('holding')
  const { items: budgets } = useCollection<BudgetCategory>('budget')
  const { items: goals } = useCollection<Goal>('goal')
  const { items: snapshots } = useCollection<Snapshot>('snapshot')
  const { meta } = usePrices() // subscribe so the page re-renders when live prices refresh
  const { fx, cryptoUsd } = liveInputs()

  const now = new Date()
  const y = now.getFullYear()
  const m0 = now.getMonth()
  const monthLabel = now.toLocaleDateString('en-GB', { month: 'long' })

  // Owner-filtered inputs: accounts/holdings restricted to the selected owner, transactions
  // restricted via matchesOwner (shared txns count for both people). Balance derivation
  // (accountBalance/cashOnHandIdr/debtIdr/netWorthIdr) still needs the FULL txns list — an
  // account's balance depends on every transaction that touches it, not just who entered it.
  const ownedAccounts = owner === 'All' ? accounts : accounts.filter((a) => a.owner === owner)
  const ownedHoldings = owner === 'All' ? holdings : holdings.filter((h) => h.owner === owner)
  const ownedTxns = txns.filter((t) => matchesOwner(t, owner))

  const port = portfolioTotals(ownedHoldings, fx, cryptoUsd)
  const spend = monthlySpending(ownedTxns, budgets, fx, y, m0)
  const atRisk: AtRiskItem[] = budgetsWithDerivedSpent(budgets, ownedTxns, fx, y, m0)
    .map((c) => ({
      id: c.id,
      name: c.name,
      percent: c.budget > 0 ? Math.round((c.spent / c.budget) * 100) : 0,
      color: c.color,
      icon: BUDGET_ICON[c.icon] ?? MoreHorizontal,
      overAmountIdr: c.spent - c.budget,
    }))
    .filter((c) => c.percent >= 90)
    .sort((a, b) => b.percent - a.percent)
    .slice(0, 3)
  const nwValue = netWorthIdr(ownedAccounts, ownedHoldings, txns, fx, cryptoUsd)
  const cashValue = cashOnHandIdr(ownedAccounts, txns, fx)
  const debtValue = debtIdr(ownedAccounts, txns, fx)
  const accountsCount = ownedAccounts.filter((a) => LIQUID_TYPES.includes(a.type)).length
  const card = ownedAccounts.find((a) => a.type === 'credit_card')
  const fxLabel = formatFxDate(meta.fetchedAt)

  // Prior-month baseline for the change badges/comparisons below. `snapshotForMonth` returns
  // undefined when the household has no recorded snapshot for that calendar month (fresh
  // install, or the app hasn't been open since before it) — `percentChange` in turn returns null
  // for a missing/zero baseline, and every consumer must render an honest "no data" state for
  // null rather than a fabricated 0%.
  const prevMonth0 = m0 === 0 ? 11 : m0 - 1
  const prevMonthYear = m0 === 0 ? y - 1 : y
  const prevMonthSnap = snapshotForMonth(snapshots, prevMonthYear, prevMonth0)
  const netWorthChangePercent = prevMonthSnap ? percentChange(nwValue, prevMonthSnap.netWorthIdr) : null
  const cashChangePercent = prevMonthSnap ? percentChange(cashValue, prevMonthSnap.cashIdr) : null
  const prevMonthLabel = new Date(prevMonthYear, prevMonth0, 1).toLocaleDateString('en-GB', { month: 'short' })
  const lastYearLabel = `${now.toLocaleDateString('en-GB', { month: 'short' })} ${y - 1}`

  // Real per-month spend totals — `spendingTrend` (already used by the Analysis page) sums the
  // actual ledger for each of the last 6 calendar months, so the sparkline and the "vs" badges
  // below all trace back to the same real transactions, never a fabricated series.
  const spendTrend = spendingTrend(ownedTxns, fx, 6, now)
  const maxTrendSpend = Math.max(...spendTrend.map((p) => p.spent), 1)
  const trendPoints = spendTrend
    .map((p, i) => `${(i / (spendTrend.length - 1)) * 100},${20 - (p.spent / maxTrendSpend) * 20}`)
    .join(' ')
  const prevMonthSpent = monthlySpending(ownedTxns, budgets, fx, prevMonthYear, prevMonth0).spent
  const lastYearSpent = monthlySpending(ownedTxns, budgets, fx, y - 1, m0).spent
  const spendVsLastMonthPercent = percentChange(spend.spent, prevMonthSpent)
  const spendVsLastYearPercent = percentChange(spend.spent, lastYearSpent)

  return (
    <Screen wideOnDesktop>
      {/* --- Mobile layout --- */}
      <div className="lg:hidden">
        <ProfileHeader revealed={revealed} onToggleReveal={() => setRevealed((r) => !r)} />
        <OwnerFilter value={owner} onChange={setOwner} />

        <div className="mt-5">
          <HeroCards
            layout="carousel"
            revealed={revealed}
            netWorthValue={nwValue}
            netWorthChangePercent={netWorthChangePercent}
            fxLabel={fxLabel}
            cashValue={cashValue}
            cashChangePercent={cashChangePercent}
            prevMonthLabel={prevMonthLabel}
            accountsCount={accountsCount}
            portfolioValue={port.currentValueIdr}
            portfolioGain={port.gainIdr}
            portfolioGainPercent={port.gainPercent}
            debtValue={debtValue}
            nextDue={card?.dueDate ?? '—'}
          />
        </div>

        <div className="mt-5 flex justify-between px-1.5">
          {quickActions.map(({ label, icon: Icon, to, hero }) => (
            <Link key={label} to={to} className="flex flex-col items-center gap-2">
              <div
                className="flex h-14 w-14 items-center justify-center rounded-full border"
                style={
                  hero
                    ? { background: 'linear-gradient(140deg,#B44CF6,#7C3AED)', borderColor: 'transparent' }
                    : { background: 'var(--surface)', borderColor: 'var(--border)' }
                }
              >
                <Icon size={20} strokeWidth={1.8} color={hero ? '#fff' : 'var(--text-2)'} />
              </div>
              <div className="text-[11.5px]" style={{ color: hero ? 'var(--text-2)' : 'var(--text-3)' }}>
                {label}
              </div>
            </Link>
          ))}
        </div>

        <SpendingCard
          trendPoints={trendPoints}
          spend={spend}
          monthLabel={monthLabel}
          prevMonthLabel={prevMonthLabel}
          lastYearLabel={lastYearLabel}
          vsLastMonthPercent={spendVsLastMonthPercent}
          vsLastYearPercent={spendVsLastYearPercent}
        />
        <AtRiskCard atRisk={atRisk} />

        {/* Credit card */}
        {card && <CreditCardPanel card={card} txns={txns} />}

        <RenewalsCard fx={fx} />

        <GoalsRow goals={goals} accounts={accounts} txns={txns} portfolioValue={port.currentValueIdr} fx={fx} />

        <PortfolioLinkCard portfolioValue={port.currentValueIdr} gainIdr={port.gainIdr} gainPercent={port.gainPercent} />

        <RecentTransactionsCard txns={ownedTxns} />

        <FullBreakdownLink />
      </div>

      {/* --- Desktop 3-column reflow --- */}
      <div className="hidden lg:block">
        <DesktopDashboard
          owner={owner}
          setOwner={setOwner}
          trendPoints={trendPoints}
          card={card}
          revealed={revealed}
          spend={spend}
          monthLabel={monthLabel}
          prevMonthLabel={prevMonthLabel}
          lastYearLabel={lastYearLabel}
          spendVsLastMonthPercent={spendVsLastMonthPercent}
          spendVsLastYearPercent={spendVsLastYearPercent}
          netWorthValue={nwValue}
          netWorthChangePercent={netWorthChangePercent}
          fxLabel={fxLabel}
          cashValue={cashValue}
          cashChangePercent={cashChangePercent}
          accountsCount={accountsCount}
          portfolioValue={port.currentValueIdr}
          portfolioGain={port.gainIdr}
          portfolioGainPercent={port.gainPercent}
          debtValue={debtValue}
          nextDue={card?.dueDate ?? '—'}
          atRisk={atRisk}
          ownedTxns={ownedTxns}
          goals={goals}
          accounts={accounts}
          txns={txns}
          fx={fx}
          budgets={budgets}
          year={y}
          month0={m0}
        />
      </div>
    </Screen>
  )
}

interface HeroSlideProps {
  label: string
  amount: string
  sub: string
  footLabel: string
  badge: string
  gradient: string
  icon: typeof Wallet
  revealed: boolean
  onReveal?: () => void
  onIconClick?: () => void
}

function HeroSlide({ label, amount, sub, footLabel, badge, gradient, icon: Icon, revealed, onReveal, onIconClick }: HeroSlideProps) {
  const blurred = !revealed
  return (
    <div
      className="rounded-[24px] p-5 shadow-[0_16px_40px_rgba(124,58,237,0.28)]"
      style={{ background: gradient, cursor: blurred ? 'pointer' : undefined, containerType: 'inline-size' }}
      onClick={blurred ? onReveal : undefined}
      role={blurred ? 'button' : undefined}
      tabIndex={blurred ? 0 : undefined}
      aria-label={blurred ? `Reveal ${label}` : undefined}
      onKeyDown={
        blurred
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') onReveal?.()
            }
          : undefined
      }
    >
      <div className="flex items-center justify-between">
        <div className="text-[12px] font-semibold text-white/85">{label}</div>
        <div
          className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-white/20 transition-colors hover:bg-white/30"
          style={{ cursor: onIconClick ? 'pointer' : undefined }}
          role={onIconClick ? 'button' : undefined}
          tabIndex={onIconClick ? 0 : undefined}
          aria-label={onIconClick ? `View ${label} in Analysis` : undefined}
          onClick={
            onIconClick
              ? (e) => {
                  e.stopPropagation()
                  onIconClick()
                }
              : undefined
          }
          onKeyDown={
            onIconClick
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.stopPropagation()
                    onIconClick()
                  }
                }
              : undefined
          }
        >
          <Icon size={14} strokeWidth={2} color="#fff" />
        </div>
      </div>
      <div
        className="mt-2.5 truncate font-extrabold tracking-[-0.5px] text-white tnum"
        style={{ fontSize: 'clamp(20px, 14px + 4cqw, 32px)' }}
      >
        <Hidden revealed={revealed}>{amount}</Hidden>
      </div>
      <div className="mt-1 text-[11px] tnum text-white/75">{sub}</div>
      <div className="mt-4 flex items-center justify-between">
        <div className="text-[11.5px] text-white/80">{footLabel}</div>
        <div className="rounded-full px-3.5 py-1.5 text-[11.5px] font-bold tnum" style={{ background: '#F5F5F7', color: '#111114' }}>
          <Hidden revealed={revealed}>{badge}</Hidden>
        </div>
      </div>
    </div>
  )
}

interface HeroCarouselProps {
  revealed: boolean
  netWorthValue: number
  netWorthChangePercent: number | null
  fxLabel: string
  cashValue: number
  cashChangePercent: number | null
  prevMonthLabel: string
  accountsCount: number
  portfolioValue: number
  portfolioGain: number
  portfolioGainPercent: number
  debtValue: number
  nextDue: string
}

function HeroCards({
  layout,
  revealed,
  netWorthValue,
  netWorthChangePercent,
  fxLabel,
  cashValue,
  cashChangePercent,
  prevMonthLabel,
  accountsCount,
  portfolioValue,
  portfolioGain,
  portfolioGainPercent,
  debtValue,
  nextDue,
}: HeroCarouselProps & { layout: 'carousel' | 'grid' }) {
  const navigate = useNavigate()
  // Global reveal (header eye toggle) shows every card. When the global toggle is off,
  // an individual card can still be tapped/clicked to reveal just that card, without
  // affecting the others or the global setting.
  const [revealedCards, setRevealedCards] = useState<Set<string>>(new Set())

  function isCardRevealed(key: string): boolean {
    return revealed || revealedCards.has(key)
  }

  function revealCard(key: string) {
    setRevealedCards((prev) => (prev.has(key) ? prev : new Set(prev).add(key)))
  }

  const slides = [
    <HeroSlide
      key="nw"
      revealed={isCardRevealed('nw')}
      onReveal={() => revealCard('nw')}
      onIconClick={() => navigate('/analysis#networth')}
      label="Net worth"
      amount={formatAmount(netWorthValue, 'IDR')}
      sub={`≈ consolidated in IDR · FX ${fxLabel}`}
      footLabel="Accounts + investments − debts"
      badge={changeBadge(netWorthChangePercent, prevMonthLabel)}
      gradient="linear-gradient(140deg,#B44CF6,#7C3AED)"
      icon={TrendingUp}
    />,
    <HeroSlide
      key="cash"
      revealed={isCardRevealed('cash')}
      onReveal={() => revealCard('cash')}
      onIconClick={() => navigate('/analysis#cash')}
      label="Cash on hand"
      amount={formatAmount(cashValue, 'IDR')}
      sub={`liquid across ${accountsCount} accounts`}
      footLabel="Banks + e-money + cash"
      badge={changeBadge(cashChangePercent, prevMonthLabel)}
      gradient="linear-gradient(140deg,#2DD4BF,#0EA5A0)"
      icon={Landmark}
    />,
    <HeroSlide
      key="port"
      revealed={isCardRevealed('port')}
      onReveal={() => revealCard('port')}
      onIconClick={() => navigate('/analysis#portfolio')}
      label="Portfolio"
      amount={`≈ ${formatAmount(portfolioValue, 'IDR')}`}
      sub="gold · stocks · reksadana · crypto"
      footLabel={`+${formatAmount(portfolioGain, 'IDR')} all-time`}
      badge={`↑ ${portfolioGainPercent.toFixed(1)}%`}
      gradient="linear-gradient(140deg,#F6A93B,#EA7317)"
      icon={TrendingUp}
    />,
    <HeroSlide
      key="debt"
      revealed={isCardRevealed('debt')}
      onReveal={() => revealCard('debt')}
      onIconClick={() => navigate('/analysis#debt')}
      label="Total owed"
      amount={formatAmount(debtValue, 'IDR')}
      sub="credit cards + loans"
      footLabel={`next due ${nextDue}`}
      badge="Pay bills"
      gradient="linear-gradient(140deg,#F87171,#DC2626)"
      icon={CreditCard}
    />,
  ]

  if (layout === 'grid') {
    // Net worth (first slide) gets extra width on xl+ to echo the mockup's
    // prominent hero treatment — it's the headline number, cash on hand is
    // the secondary one, portfolio/debt stay supporting.
    return <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-[1.6fr_1fr_1fr_1fr]">{slides}</div>
  }

  return <Carousel>{slides}</Carousel>
}

/** One "vs [period]" mini-stat in the spending card. `percent` is null when there's no real
 *  baseline for that period (no prior-month/prior-year data yet) — rendered as an honest "—"
 *  rather than a fabricated 0%. Spending is inverted vs the hero cards: a *decrease* is the good
 *  (pos) outcome, an *increase* is the bad (neg) one. */
function SpendCompareStat({ label, percent }: { label: string; percent: number | null }) {
  return (
    <div className="flex-1 rounded-[14px] p-2.5" style={{ background: 'var(--surface-2)' }}>
      <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
        {label}
      </div>
      {percent === null ? (
        <div className="mt-0.5 text-[13px] font-bold tnum" style={{ color: 'var(--text-3)' }}>
          &mdash;
        </div>
      ) : (
        <div className="mt-0.5 text-[13px] font-bold tnum" style={{ color: percent <= 0 ? 'var(--text-pos)' : 'var(--text-neg)' }}>
          {percent <= 0 ? '↓' : '↑'} {Math.abs(percent).toFixed(1)}%
        </div>
      )}
    </div>
  )
}

function SpendingCard({
  trendPoints,
  spend,
  monthLabel,
  prevMonthLabel,
  lastYearLabel,
  vsLastMonthPercent,
  vsLastYearPercent,
  className = 'mt-[22px]',
}: {
  trendPoints: string
  spend: MonthlySpending
  monthLabel: string
  prevMonthLabel: string
  lastYearLabel: string
  vsLastMonthPercent: number | null
  vsLastYearPercent: number | null
  className?: string
}) {
  return (
    <Surface className={className}>
      <div className="flex items-baseline justify-between">
        <div className="text-[14px] font-bold">{monthLabel} spending</div>
        <div className="text-[11.5px] tnum" style={{ color: 'var(--text-3)' }}>
          {spend.percent}% of budget
        </div>
      </div>
      <div className="mt-2.5 flex items-baseline gap-2">
        <div className="text-[22px] font-extrabold tnum">{formatAmount(spend.spent, 'IDR')}</div>
        <div className="text-[12px] tnum" style={{ color: 'var(--text-3)' }}>
          of {formatAmount(spend.budget, 'IDR')}
        </div>
      </div>
      <div className="mt-3">
        <GradientProgressBar percent={spend.percent} />
      </div>
      <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
        {spend.breakdown.map((b) => (
          <div key={b.name} style={{ width: `${b.percent}%`, background: b.color }} />
        ))}
      </div>
      <div className="mt-3 flex flex-col gap-2 text-xs">
        {spend.breakdown.slice(0, 3).map((b) => (
          <div key={b.name} className="flex items-center gap-2">
            <div className="h-2 w-2 shrink-0 rounded-full" style={{ background: b.color }} />
            <div style={{ color: 'var(--text-2)' }}>{b.name}</div>
            <div className="ml-auto font-semibold tnum">{formatAmount(b.amount, 'IDR')}</div>
            <div className="w-[34px] text-right tnum" style={{ color: 'var(--text-3)' }}>
              {b.percent}%
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3.5 flex gap-2">
        <SpendCompareStat label={`vs ${prevMonthLabel}`} percent={vsLastMonthPercent} />
        <SpendCompareStat label={`vs ${lastYearLabel}`} percent={vsLastYearPercent} />
        <div className="flex-[1.4] rounded-[14px] p-2.5" style={{ background: 'var(--surface-2)' }}>
          <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
            6-month trend
          </div>
          <svg width="100%" height="22" viewBox="0 0 100 22" preserveAspectRatio="none" className="mt-1 block">
            <polyline points={trendPoints} fill="none" stroke="#B44CF6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      </div>
    </Surface>
  )
}

function AtRiskCard({ atRisk, className = 'mt-4' }: { atRisk: AtRiskItem[]; className?: string }) {
  return (
    <Surface className={className}>
      <div className="flex items-baseline justify-between">
        <div className="text-[14px] font-bold">Budgets at risk</div>
        <Link to="/budgets" className="text-[11.5px]" style={{ color: 'var(--accent-link)' }}>
          All budgets
        </Link>
      </div>
      {atRisk.length === 0 ? (
        <div className="mt-3 text-[12px]" style={{ color: 'var(--text-3)' }}>
          Nothing over 90% of budget — on track. 🎉
        </div>
      ) : (
        atRisk.map((r) => (
          <div key={r.id} className="mt-3 flex items-center gap-3">
            <CategoryIcon icon={r.icon} color={r.color} />
            <div className="min-w-0 flex-1">
              <div className="flex justify-between text-[12.5px]">
                <div className="font-semibold">{r.name}</div>
                <div className="font-bold tnum" style={{ color: r.color }}>
                  {r.percent}% {r.percent > 100 ? `· over ${formatAmount(r.overAmountIdr, 'IDR')}` : ''}
                </div>
              </div>
              <div className="mt-1.5">
                <ProgressBar percent={r.percent} color={r.color} height={6} />
              </div>
            </div>
          </div>
        ))
      )}
    </Surface>
  )
}

function RenewalsCard({ fx, className = 'mt-4' }: { fx: FxToIdr; className?: string }) {
  const { items: subs } = useCollection<Subscription>('subscription')
  const subscriptions = [...subs].sort((a, b) => a.renewsInDays - b.renewsInDays)
  return (
    <Surface className={className}>
      <div className="flex items-baseline justify-between">
        <div className="text-[14px] font-bold">Upcoming renewals</div>
        <Link to="/subscriptions" className="text-[11.5px]" style={{ color: 'var(--accent-link)' }}>
          All
        </Link>
      </div>
      {subscriptions.slice(0, 2).map((s, i) => (
        <div
          key={s.id}
          className="flex items-center gap-3 py-2.5"
          style={i === 0 ? { borderBottom: '1px solid var(--border)' } : undefined}
        >
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-bold"
            style={{ background: `${s.color}24`, color: s.color }}
          >
            {s.initial}
          </div>
          <div className="flex-1">
            <div className="text-[13px] font-semibold">{s.name}</div>
            <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
              renews in {s.renewsInDays} days · {s.owner}
            </div>
          </div>
          {s.currency === 'IDR' ? (
            <div className="text-[13px] font-semibold tnum">{formatAmount(s.amount, 'IDR')}</div>
          ) : (
            <div className="text-right">
              <div className="text-[13px] font-semibold tnum">
                {formatAmount(s.amount, s.currency)}{' '}
                <span
                  className="ml-1 rounded px-1 py-0.5 text-[9px] font-bold"
                  style={{ background: 'var(--track)', color: 'var(--text-3)' }}
                >
                  {s.currency}
                </span>
              </div>
              <div className="text-[10px] tnum" style={{ color: 'var(--text-3)' }}>
                ≈ {formatAmount(toIdr(s.amount, s.currency, fx), 'IDR')}
              </div>
            </div>
          )}
        </div>
      ))}
    </Surface>
  )
}

function RecentTransactionsCard({ txns, className = 'mt-4' }: { txns: Transaction[]; className?: string }) {
  const transactions = [...txns].sort((a, b) => (a.date < b.date ? 1 : -1))
  return (
    <Surface className={className}>
      <div className="flex items-baseline justify-between">
        <div className="text-[14px] font-bold">Recent transactions</div>
        <Link to="/transactions" className="text-[11.5px]" style={{ color: 'var(--accent-link)' }}>
          View all
        </Link>
      </div>
      {transactions.slice(0, 3).map((t, i) => {
        const icon = t.category === 'Groceries' ? ShoppingCart : t.category === 'Transport' ? Repeat : t.type === 'income' ? TrendingUp : Wallet
        return (
          <div
            key={t.id}
            className="flex items-center gap-3 py-2.5"
            style={i < 2 ? { borderBottom: '1px solid var(--border)' } : undefined}
          >
            <CategoryIcon icon={icon} color={t.categoryColor} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <div className="text-[13px] font-semibold">{t.merchant}</div>
                {t.shared && <SharedBadge />}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
                {t.account} · <span style={{ color: 'var(--accent-link)' }}>{t.source}</span>
              </div>
            </div>
            <div className="text-[13px] font-semibold tnum" style={{ color: t.amount > 0 ? 'var(--text-pos)' : 'var(--text-neg)' }}>
              {t.amount > 0 ? '+' : ''}
              {formatAmount(t.amount, t.currency)}
            </div>
          </div>
        )
      })}
    </Surface>
  )
}

function CreditCardPanel({ card, txns, className = 'mt-4' }: { card: Account; txns: Transaction[]; className?: string }) {
  const cardBalance = accountBalance(card, txns)
  const usage = creditCardUsage(cardBalance, card.creditLimit)
  return (
    <Surface className={className} style={{ containerType: 'inline-size' }}>
      <div className="flex items-baseline justify-between">
        <div className="text-[14px] font-bold">Credit card</div>
        <div className="text-[11px] font-semibold" style={{ color: '#F59E0B' }}>
          due {card.dueDate}
        </div>
      </div>
      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        <div className="min-w-0 truncate text-[12.5px]" style={{ color: 'var(--text-2)' }}>
          {card.name} · {card.masked}
        </div>
        <div
          className="shrink-0 truncate font-bold tnum"
          style={{ color: 'var(--text-neg)', fontSize: 'clamp(13px, 10px + 2cqw, 15px)' }}
        >
          {formatAmount(cardBalance, card.currency)}
        </div>
      </div>
      {usage ? (
        <>
          <div className="mt-2.5">
            <ProgressBar percent={usage.percent} color="#B44CF6" height={6} />
          </div>
          <div className="mt-1.5 flex justify-between text-[10.5px] tnum" style={{ color: 'var(--text-3)' }}>
            <div>
              {/* usage is only non-null when card.creditLimit was defined and > 0 (see
                  creditCardUsage) — rather than re-reading that optional field with a `!`
                  assertion (exactly the pattern that let an earlier Infinity%/NaN% bug through),
                  reconstruct the same limit from usage's own already-guaranteed-defined numbers. */}
              {Math.round(usage.percent)}% of {formatAmount(usage.available + Math.abs(cardBalance), card.currency)} limit
            </div>
            <div>available {formatAmount(usage.available, card.currency)}</div>
          </div>
        </>
      ) : (
        <div className="mt-2.5 text-[11px]" style={{ color: '#F59E0B' }}>
          No credit limit set —{' '}
          <Link to={`/accounts/${card.id}/edit`} style={{ textDecoration: 'underline' }}>
            add one
          </Link>{' '}
          to see utilization.
        </div>
      )}
    </Surface>
  )
}

function GoalsRow({
  goals,
  accounts,
  txns,
  portfolioValue,
  fx,
  className = 'mt-4',
}: {
  goals: Goal[]
  accounts: Account[]
  txns: Transaction[]
  portfolioValue: number
  fx: FxToIdr
  className?: string
}) {
  return (
    <div className={`${className} flex gap-3`}>
      {goals.slice(0, 2).map((g) => {
        const gSaved = goalSaved(g, goals, accounts, txns, portfolioValue, fx)
        const gPercent = g.target > 0 ? Math.round((gSaved / g.target) * 100) : 0
        return (
          <Link to="/goals" key={g.id} className="flex-1">
            <Surface className="!p-4">
              <DonutRing percent={gPercent} color={g.color} />
              <div className="mt-2.5 text-[12.5px] font-semibold">{g.name}</div>
              <div className="mt-0.5 text-[10.5px]" style={{ color: g.color }}>
                {g.statusText}
              </div>
            </Surface>
          </Link>
        )
      })}
    </div>
  )
}

function PortfolioLinkCard({
  portfolioValue,
  gainIdr,
  gainPercent,
  className = 'mt-4',
}: {
  portfolioValue: number
  gainIdr: number
  gainPercent: number
  className?: string
}) {
  return (
    <Link to="/investments">
      <Surface className={`${className} flex items-center gap-3`}>
        <CategoryIcon icon={TrendingUp} color="#34D399" />
        <div className="flex-1">
          <div className="text-[13px] font-bold">Portfolio</div>
          <div className="text-[11px] tnum" style={{ color: 'var(--text-3)' }}>
            ≈ {formatAmount(portfolioValue, 'IDR')}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[13px] font-bold tnum" style={{ color: 'var(--text-pos)' }}>
            +{formatAmount(gainIdr, 'IDR')}
          </div>
          <div className="text-[10.5px] tnum" style={{ color: 'var(--text-pos)' }}>
            ↑ {gainPercent.toFixed(1)}%
          </div>
        </div>
      </Surface>
    </Link>
  )
}

/**
 * "Where the month's money went" — income splitting into spent vs saved, and spent fanning out
 * into its top categories, as a hand-rolled Sankey ribbon chart (see `cashFlowSankey` /
 * `SankeyChart`). Desktop-only: it replaces the D1 placeholder slot in `DesktopDashboard`.
 */
function CashFlowCard({
  txns,
  budgets,
  fx,
  year,
  month0,
  className = '',
}: {
  txns: Transaction[]
  budgets: BudgetCategory[]
  fx: FxToIdr
  year: number
  month0: number
  className?: string
}) {
  const data = cashFlowSankey(txns, budgets, fx, year, month0)
  return (
    <Surface className={className}>
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <div className="text-[14px] font-bold">Where the month&rsquo;s money went</div>
          <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-3)' }}>
            income → spent / saved → categories
          </div>
        </div>
      </div>
      <div className="mt-4">
        <SankeyChart data={data} height={220} />
      </div>
    </Surface>
  )
}

function FullBreakdownLink({ className = 'mt-4' }: { className?: string }) {
  return (
    <Link
      to="/summary"
      className={`${className} flex items-center gap-3 rounded-[20px] border p-4`}
      style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
    >
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
        style={{ background: 'rgba(180,76,246,.16)', color: 'var(--accent-link)' }}
      >
        <BarChart3 size={20} strokeWidth={1.9} />
      </div>
      <div className="flex-1">
        <div className="text-[13.5px] font-bold">Full financial breakdown</div>
        <div className="text-[11.5px]" style={{ color: 'var(--text-3)' }}>
          Every metric in one place — net worth, cash, budgets, goals
        </div>
      </div>
      <div className="text-[18px]" style={{ color: 'var(--text-3)' }}>
        →
      </div>
    </Link>
  )
}

function DesktopDashboard({
  owner,
  setOwner,
  trendPoints,
  card,
  revealed,
  spend,
  monthLabel,
  prevMonthLabel,
  lastYearLabel,
  spendVsLastMonthPercent,
  spendVsLastYearPercent,
  netWorthValue,
  netWorthChangePercent,
  fxLabel,
  cashValue,
  cashChangePercent,
  accountsCount,
  portfolioValue,
  portfolioGain,
  portfolioGainPercent,
  debtValue,
  nextDue,
  atRisk,
  ownedTxns,
  goals,
  accounts,
  txns,
  fx,
  budgets,
  year,
  month0,
}: {
  owner: Owner
  setOwner: (o: Owner) => void
  trendPoints: string
  card: Account | undefined
  revealed: boolean
  spend: MonthlySpending
  monthLabel: string
  lastYearLabel: string
  spendVsLastMonthPercent: number | null
  spendVsLastYearPercent: number | null
  atRisk: AtRiskItem[]
  ownedTxns: Transaction[]
  goals: Goal[]
  accounts: Account[]
  txns: Transaction[]
  fx: FxToIdr
  budgets: BudgetCategory[]
  year: number
  month0: number
} & Omit<HeroCarouselProps, 'revealed'>) {
  const { active } = useProfile()
  return (
    <>
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[34px] font-extrabold tracking-[-0.5px]">Hi, {active}!</div>
          <div className="mt-1 text-sm" style={{ color: 'var(--text-3)' }}>
            Let&rsquo;s manage your money.
          </div>
        </div>
        <div className="w-[260px]">
          <OwnerFilter value={owner} onChange={setOwner} />
        </div>
      </div>

      <div className="mt-6">
        <HeroCards
          layout="grid"
          revealed={revealed}
          netWorthValue={netWorthValue}
          netWorthChangePercent={netWorthChangePercent}
          fxLabel={fxLabel}
          cashValue={cashValue}
          cashChangePercent={cashChangePercent}
          prevMonthLabel={prevMonthLabel}
          accountsCount={accountsCount}
          portfolioValue={portfolioValue}
          portfolioGain={portfolioGain}
          portfolioGainPercent={portfolioGainPercent}
          debtValue={debtValue}
          nextDue={nextDue}
        />
      </div>

      {/* Main column (charts + cash-flow slot) + 340px right rail of at-a-glance
          panels — echoes the mockup's 1fr / 340px overview split. */}
      <div className="mt-5 grid grid-cols-1 items-start gap-5 xl:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-5">
          <SpendingCard
            trendPoints={trendPoints}
            spend={spend}
            monthLabel={monthLabel}
            prevMonthLabel={prevMonthLabel}
            lastYearLabel={lastYearLabel}
            vsLastMonthPercent={spendVsLastMonthPercent}
            vsLastYearPercent={spendVsLastYearPercent}
            className=""
          />
          <CashFlowCard txns={ownedTxns} budgets={budgets} fx={fx} year={year} month0={month0} />
          {card && <CreditCardPanel card={card} txns={txns} className="" />}
        </div>
        <div className="flex flex-col gap-5">
          <AtRiskCard atRisk={atRisk} className="" />
          <RenewalsCard fx={fx} className="" />
          <GoalsRow goals={goals} accounts={accounts} txns={txns} portfolioValue={portfolioValue} fx={fx} className="" />
          <PortfolioLinkCard portfolioValue={portfolioValue} gainIdr={portfolioGain} gainPercent={portfolioGainPercent} className="" />
          <RecentTransactionsCard txns={ownedTxns} className="" />
          <FullBreakdownLink className="" />
        </div>
      </div>
    </>
  )
}
