import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Download, X } from 'lucide-react'
import { Screen, Surface } from '../components/Screen'
import { BackBar } from '../components/TopBar'
import { OwnerFilter, type Owner } from '../components/OwnerFilter'
import { ProgressBar } from '../components/ProgressBar'
import { CategoryIcon } from '../components/CategoryIcon'
import { BarChart } from '../components/charts/BarChart'
import { LineChart } from '../components/charts/LineChart'
import { DonutChart } from '../components/charts/DonutChart'
import { EmptyChartState } from '../components/charts/common'
import { formatAmount } from '../data/currency'
import type { Account, Transaction, Holding, BudgetCategory } from '../data/mockData'
import type { Snapshot } from '../data/snapshots'
import { useCollection } from '../data/useCollection'
import { liveInputs } from '../data/aggregates'
import { matchesOwner, iconForCategory } from '../data/derive'
import { usePrices } from '../data/PricesContext'
import {
  budgetPerformance,
  portfolioAllocation,
  netWorthTrend,
  ownerComparison,
  spendingBuckets,
  categoryBreakdownWithDelta,
  categoryDeepDive,
  byCurrencyBreakdown,
  categoriesToCsv,
  type Granularity,
  type TrendBucket,
  type CategoryDeepDive,
} from '../data/analysis'

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const INCOME_COLOR = '#34D399'
const SPEND_COLOR = '#F87171'
const BAS_COLOR = '#B44CF6'
const TERE_COLOR = '#F472B6'

const GRANULARITY_LABEL: Record<Granularity, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' }
const GRANULARITIES: Granularity[] = ['daily', 'weekly', 'monthly', 'yearly']

function shortMonthLabel(monthKey: string): string {
  const m = Number(monthKey.split('-')[1])
  return MONTH_LABELS[m - 1] ?? monthKey
}

/** Delta colouring by direction of *spend*: an increase is red, a decrease is green, flat/no-prior-period is `--text-3`, a brand-new category uses the link accent. */
function deltaColor(deltaPct: number | null | 'new'): string {
  if (deltaPct === null || deltaPct === 0) return 'var(--text-3)'
  if (deltaPct === 'new') return 'var(--accent-link)'
  return deltaPct > 0 ? SPEND_COLOR : INCOME_COLOR
}

/** No prior period to compare against renders as `—`, never `0%`; a prior period with zero spend in this category renders as `new`. */
function deltaLabel(deltaPct: number | null | 'new'): string {
  if (deltaPct === null) return '—'
  if (deltaPct === 'new') return 'new'
  if (deltaPct === 0) return '0%'
  return `${deltaPct > 0 ? '↑' : '↓'} ${Math.abs(deltaPct).toFixed(0)}%`
}

/** The full displayed window's range, e.g. "Feb – Jul" — used for the unfiltered subtitle. */
function windowRangeLabel(buckets: TrendBucket[]): string {
  if (buckets.length === 0) return '—'
  const first = buckets[0]
  const last = buckets[buckets.length - 1]
  return first.key === last.key ? first.rangeLabel : `${first.label} – ${last.label}`
}

function formatFxDate(fetchedAt: number | null): string {
  if (!fetchedAt) return 'pending first sync'
  return new Date(fetchedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-6 text-[12px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
      {children}
    </div>
  )
}

export function Analysis() {
  const { items: accounts } = useCollection<Account>('account')
  const { items: txns } = useCollection<Transaction>('transaction')
  const { items: holdings } = useCollection<Holding>('holding')
  const { items: budgets } = useCollection<BudgetCategory>('budget')
  const { items: snapshots } = useCollection<Snapshot>('snapshot')
  const { meta } = usePrices() // subscribe so the page re-renders when live prices refresh
  const { fx, cryptoUsd } = liveInputs()
  const navigate = useNavigate()

  const [owner, setOwner] = useState<Owner>('All')
  const [granularity, setGranularity] = useState<Granularity>('monthly')
  const [selectedBucketKey, setSelectedBucketKey] = useState<string | null>(null)
  const [openCategory, setOpenCategory] = useState<string | null>(null)

  const location = useLocation()
  const userScrolledAwayRef = useRef(false)

  // A new hash navigation re-arms the auto-scroll; it should be allowed to land once even if
  // the previous target had already been "escaped" by the user.
  useEffect(() => {
    userScrolledAwayRef.current = false
  }, [location.hash])

  // Any manual scroll gesture from the user means "stop auto-scrolling me" — the goal is landing
  // on the section once, not fighting the user if they've since scrolled away themselves.
  useEffect(() => {
    function markUserScroll() {
      userScrolledAwayRef.current = true
    }
    window.addEventListener('wheel', markUserScroll, { passive: true })
    window.addEventListener('touchmove', markUserScroll, { passive: true })
    return () => {
      window.removeEventListener('wheel', markUserScroll)
      window.removeEventListener('touchmove', markUserScroll)
    }
  }, [])

  // Re-fire as the async-loaded collections (PouchDB via useCollection) resolve and change section
  // heights above the target — location.hash alone never changes again once landed, so without
  // these deps the scroll races layout (client-side navigate() doesn't trigger native fragment
  // scroll, unlike a full page load) and can land at scrollY 0. `scrollIntoView` reads committed
  // DOM layout, which React guarantees is up to date by the time this effect runs, so no extra
  // rAF/timer deferral is needed — and 'auto' (instant) avoids a smooth-scroll animation racing
  // a layout that may still be settling from the next collection to resolve.
  useEffect(() => {
    if (!location.hash) return
    if (userScrolledAwayRef.current) return
    const id = location.hash.slice(1)
    document.getElementById(id)?.scrollIntoView({ behavior: 'auto', block: 'start' })
  }, [location.hash, accounts.length, txns.length, holdings.length, budgets.length, snapshots.length])

  // A granularity change invalidates the previously-selected bucket key (buckets are re-keyed).
  useEffect(() => {
    setSelectedBucketKey(null)
  }, [granularity])

  // Esc closes the deep-dive panel, matching its backdrop-click/close-button affordances.
  useEffect(() => {
    if (!openCategory) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpenCategory(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [openCategory])

  const now = new Date()
  const year = now.getFullYear()
  const month0 = now.getMonth()
  const currentMonthLabel = `${MONTH_LABELS[month0]} ${year}`

  const ownedAccounts = owner === 'All' ? accounts : accounts.filter((a) => a.owner === owner)
  const ownedHoldings = owner === 'All' ? holdings : holdings.filter((h) => h.owner === owner)
  const ownedTxns = txns.filter((t) => matchesOwner(t, owner))

  // Section 1: spending — granularity-bucketed trend + click-to-filter.
  const buckets = spendingBuckets(ownedTxns, fx, granularity, undefined, now)
  const activeIndex = selectedBucketKey ? buckets.findIndex((b) => b.key === selectedBucketKey) : buckets.length - 1
  const activeBucket = buckets[activeIndex] ?? buckets[buckets.length - 1]
  const categories = activeIndex >= 0 ? categoryBreakdownWithDelta(ownedTxns, fx, buckets, activeIndex) : []
  const categoryTotal = categories.reduce((s, c) => s + c.amount, 0)
  const subtitleRangeLabel = selectedBucketKey && activeBucket ? activeBucket.rangeLabel : windowRangeLabel(buckets)
  const dive: CategoryDeepDive | null = openCategory && activeIndex >= 0 ? categoryDeepDive(ownedTxns, fx, openCategory, buckets, activeIndex) : null

  // Section: By currency — holdings + account balances grouped by native currency.
  const currencyGroups = byCurrencyBreakdown(ownedAccounts, ownedHoldings, txns, fx, cryptoUsd)
  const fxDateLabel = formatFxDate(meta.fetchedAt)

  // Section 2: budgets — unaffected by the trend granularity/bucket filter (budgets are a
  // monthly construct), stays on the current calendar month as before.
  const budgetPerf = budgetPerformance(budgets, ownedTxns, fx, year, month0)

  // Section 3: portfolio & growth
  const allocation = portfolioAllocation(ownedHoldings, fx, cryptoUsd)
  const nwTrend = netWorthTrend(snapshots)
  const latestSnapshot = nwTrend[nwTrend.length - 1]

  // Section 4: Bas vs Tere — spend follows the selected bucket (ledger-derived, same as Section 1);
  // net worth stays point-in-time regardless (current balances/live prices, like Portfolio).
  const nowISO = now.toISOString().slice(0, 10)
  const comparison = ownerComparison(
    accounts,
    holdings,
    txns,
    fx,
    cryptoUsd,
    activeBucket?.startISO ?? nowISO,
    activeBucket?.endISO ?? nowISO
  )
  const findOwner = (o: string) => comparison.find((c) => c.owner === o)

  function handleExportCsv() {
    const csv = categoriesToCsv(categories)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `analysis-categories-${activeBucket?.key ?? 'range'}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  function handleSeeTxns() {
    if (!dive || !activeBucket) return
    navigate(
      `/transactions?category=${encodeURIComponent(dive.name)}&from=${activeBucket.startISO}&to=${activeBucket.endISO}`
    )
  }

  function handleAdjustBudget() {
    if (!dive) return
    const budget = budgets.find((b) => b.name === dive.name)
    if (budget) navigate(`/budgets/${budget.id}/edit`)
    else navigate(`/add/budget?category=${encodeURIComponent(dive.name)}`)
  }

  return (
    <Screen wide>
      <BackBar title="Analysis" />
      <OwnerFilter value={owner} onChange={setOwner} />

      {/* Section 1: spending */}
      <SectionTitle>Spending</SectionTitle>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
          {subtitleRangeLabel} · owner: {owner}
          {selectedBucketKey && (
            <button onClick={() => setSelectedBucketKey(null)} className="ml-2 font-semibold" style={{ color: 'var(--accent-link)' }}>
              Clear
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-[2px] rounded-full border p-1" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            {GRANULARITIES.map((g) => (
              <button
                key={g}
                onClick={() => setGranularity(g)}
                className="rounded-full px-3 py-1.5 text-[11px] font-semibold"
                style={
                  granularity === g
                    ? { background: 'var(--nav-pill)', color: 'var(--nav-pill-ink)' }
                    : { color: 'var(--text-3)' }
                }
              >
                {GRANULARITY_LABEL[g]}
              </button>
            ))}
          </div>
          <button
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[11px] font-semibold"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
          >
            <Download size={13} strokeWidth={1.8} />
            Export CSV
          </button>
        </div>
      </div>

      <Surface className="mt-2">
        <div className="text-[12.5px] font-bold">Income vs spend · {subtitleRangeLabel}</div>
        <div className="mt-3">
          <BarChart
            height={160}
            data={buckets.map((b) => ({
              label: b.label,
              active: activeBucket ? b.key === activeBucket.key : false,
              onClick: () => setSelectedBucketKey((prev) => (prev === b.key ? null : b.key)),
              values: [
                { value: b.income, color: INCOME_COLOR },
                { value: b.spent, color: SPEND_COLOR },
              ],
            }))}
          />
        </div>
        <div className="mt-3 flex items-center gap-4 text-[11px]">
          <div className="flex items-center gap-1.5" style={{ color: 'var(--text-2)' }}>
            <span className="h-2 w-2 rounded-full" style={{ background: INCOME_COLOR }} /> Income
          </div>
          <div className="flex items-center gap-1.5" style={{ color: 'var(--text-2)' }}>
            <span className="h-2 w-2 rounded-full" style={{ background: SPEND_COLOR }} /> Spend
          </div>
        </div>
      </Surface>

      <Surface className="mt-2.5 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <DonutChart
          slices={categories.map((c) => ({ label: c.name, value: c.amount, color: c.color }))}
          centerLabel={formatAmount(categoryTotal, 'IDR')}
          centerSub={activeBucket?.label ?? 'this month'}
        />
        <div className="w-full flex-1">
          <div className="text-[12.5px] font-bold">By category · {activeBucket?.label ?? '—'}</div>
          {categories.length === 0 && (
            <div className="mt-3 text-[11.5px]" style={{ color: 'var(--text-3)' }}>
              No spending recorded {activeBucket ? `for ${activeBucket.rangeLabel}` : 'yet'}.
            </div>
          )}
          <div className="mt-2 flex flex-col gap-1">
            {categories.slice(0, 6).map((c) => (
              <button
                key={c.name}
                onClick={() => setOpenCategory(c.name)}
                className="flex w-full items-center gap-2 rounded-[10px] px-1.5 py-1.5 text-left text-[11.5px] transition-colors hover:brightness-110"
                style={{ background: openCategory === c.name ? 'rgba(180,76,246,.08)' : 'transparent' }}
              >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.color }} />
                <div className="flex-1 truncate" style={{ color: 'var(--text-2)' }}>
                  {c.name}
                </div>
                <div className="tnum font-semibold">{formatAmount(c.amount, 'IDR')}</div>
                <div className="w-10 text-right tnum" style={{ color: 'var(--text-3)' }}>
                  {c.share.toFixed(0)}%
                </div>
                <div className="w-14 text-right tnum font-semibold" style={{ color: deltaColor(c.deltaPct) }}>
                  {deltaLabel(c.deltaPct)}
                </div>
              </button>
            ))}
          </div>
        </div>
      </Surface>

      <Surface className="mt-2.5">
        <div className="flex items-center justify-between">
          {/* Anchor for the Dashboard "Cash on hand" hero card — this is the closest analysis
              section that actually explains that figure (account balances, grouped by currency). */}
          <div id="cash" className="text-[12.5px] font-bold">By currency</div>
          <div className="flex items-center gap-1.5 text-[10px] font-bold" style={{ color: INCOME_COLOR }}>
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: INCOME_COLOR }} />
            FX {fxDateLabel}
          </div>
        </div>
        {currencyGroups.length === 0 ? (
          <div className="mt-3 text-[11.5px]" style={{ color: 'var(--text-3)' }}>
            No accounts or holdings recorded yet.
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            {currencyGroups.map((g) => (
              <div key={g.currency} className="flex items-center gap-2.5 text-[11.5px]">
                <div className="w-9 shrink-0 text-[10px] font-extrabold" style={{ color: 'var(--text-3)' }}>
                  {g.currency}
                </div>
                <div className="flex-1">
                  <ProgressBar percent={g.share} color={CURRENCY_COLOR[g.currency] ?? '#8E8E99'} height={6} />
                </div>
                <div className="w-[130px] shrink-0 text-right">
                  <div className="tnum font-semibold">{formatAmount(g.nativeTotal, g.currency)}</div>
                  {g.currency !== 'IDR' && (
                    <div className="tnum text-[9.5px]" style={{ color: 'var(--text-3)' }}>
                      ≈ {formatAmount(g.idrTotal, 'IDR')}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Surface>

      {/* Section 2: budget performance */}
      <SectionTitle>Budget performance</SectionTitle>
      <div className="mt-1 text-[10.5px]" style={{ color: 'var(--text-3)' }}>
        Budgets are tracked monthly — this always shows {currentMonthLabel}, regardless of the period selected above.
      </div>
      <Surface className="mt-2">
        {budgetPerf.length === 0 && (
          <div className="py-3 text-center text-[11.5px]" style={{ color: 'var(--text-3)' }}>
            No budgets set up yet.
          </div>
        )}
        <div className="flex flex-col gap-3">
          {budgetPerf.map((b) => {
            const color = b.over ? SPEND_COLOR : b.color
            return (
              <div key={b.name}>
                <div className="flex items-baseline justify-between text-[11.5px]">
                  <div className="font-semibold" style={{ color: 'var(--text-2)' }}>
                    {b.name}
                  </div>
                  <div className="tnum" style={{ color }}>
                    {formatAmount(b.spent, 'IDR')} <span style={{ color: 'var(--text-3)' }}>/ {formatAmount(b.budget, 'IDR')}</span>
                  </div>
                </div>
                <div className="mt-1.5">
                  <ProgressBar percent={b.pct} color={color} height={6} />
                </div>
                {b.over && (
                  <div className="mt-1 text-[10px] font-semibold" style={{ color: SPEND_COLOR }}>
                    {b.pct}% · over budget
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </Surface>

      {/* Section 3: portfolio & growth */}
      <SectionTitle>
        <span id="portfolio">Portfolio &amp; growth</span>
      </SectionTitle>
      <div className="mt-1 text-[10.5px]" style={{ color: 'var(--text-3)' }}>
        Portfolio value is live and point-in-time — it always reflects current holdings, not the period selected above.
      </div>
      <Surface className="mt-2 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <DonutChart
          slices={allocation.map((a) => ({ label: a.assetClass, value: a.valueIdr, color: assetColor(a.assetClass) }))}
          centerLabel={allocation.length > 0 ? `${allocation.length}` : '0'}
          centerSub="asset classes"
        />
        <div className="w-full flex-1">
          <div className="text-[12.5px] font-bold">Allocation by asset class</div>
          {allocation.length === 0 && (
            <div className="mt-3 text-[11.5px]" style={{ color: 'var(--text-3)' }}>
              No holdings recorded yet.
            </div>
          )}
          <div className="mt-2 flex flex-col gap-2">
            {allocation.map((a) => (
              <div key={a.assetClass} className="flex items-center gap-2 text-[11.5px]">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: assetColor(a.assetClass) }} />
                <div className="flex-1" style={{ color: 'var(--text-2)' }}>
                  {a.assetClass}
                </div>
                <div className="tnum font-semibold">{formatAmount(a.valueIdr, 'IDR')}</div>
                <div
                  className="w-14 text-right tnum"
                  style={{ color: a.gainPct >= 0 ? INCOME_COLOR : SPEND_COLOR }}
                >
                  {a.gainPct >= 0 ? '+' : ''}
                  {a.gainPct.toFixed(1)}%
                </div>
              </div>
            ))}
          </div>
        </div>
      </Surface>

      <Surface className="mt-2.5">
        {/* Anchor for the Dashboard "Net worth" hero card. */}
        <div id="networth" className="text-[12.5px] font-bold">Net worth trend</div>
        {nwTrend.length < 2 ? (
          <div className="mt-3">
            <EmptyChartState height={160} label="Trend builds up over the coming months as snapshots accumulate." />
          </div>
        ) : (
          <>
            <div className="mt-3">
              <LineChart
                height={160}
                series={[
                  {
                    points: nwTrend.map((t) => ({ x: t.month, label: shortMonthLabel(t.month), y: t.netWorthIdr })),
                    color: BAS_COLOR,
                  },
                  {
                    points: nwTrend.map((t) => ({ x: t.month, label: shortMonthLabel(t.month), y: t.portfolioIdr })),
                    color: INCOME_COLOR,
                  },
                ]}
              />
            </div>
            <div className="mt-3 flex items-center gap-4 text-[11px]">
              <div className="flex items-center gap-1.5" style={{ color: 'var(--text-2)' }}>
                <span className="h-2 w-2 rounded-full" style={{ background: BAS_COLOR }} /> Net worth
              </div>
              <div className="flex items-center gap-1.5" style={{ color: 'var(--text-2)' }}>
                <span className="h-2 w-2 rounded-full" style={{ background: INCOME_COLOR }} /> Portfolio
              </div>
            </div>
          </>
        )}
        <div className="mt-3 flex items-center justify-between border-t pt-3" style={{ borderColor: 'var(--border)' }}>
          <span id="debt" className="text-[11.5px] font-semibold" style={{ color: 'var(--text-2)' }}>
            Debt (latest snapshot)
          </span>
          <span className="text-[12.5px] font-bold tnum" style={{ color: SPEND_COLOR }}>
            {latestSnapshot ? formatAmount(latestSnapshot.debtIdr, 'IDR') : '—'}
          </span>
        </div>
      </Surface>

      {/* Section 4: Bas vs Tere */}
      <SectionTitle>Bas vs Tere</SectionTitle>
      <Surface className="mt-2">
        <div className="text-[12.5px] font-bold">Spending · {subtitleRangeLabel}</div>
        <div className="mt-3">
          <BarChart
            height={130}
            data={comparison.map((c) => ({
              label: c.owner,
              values: [{ value: c.spent, color: c.owner === 'Bas' ? BAS_COLOR : TERE_COLOR }],
            }))}
          />
        </div>
        <div className="mt-3 flex justify-between text-[11.5px]">
          <div style={{ color: 'var(--text-2)' }}>
            Bas <span className="font-bold tnum">{formatAmount(findOwner('Bas')?.spent ?? 0, 'IDR')}</span>
          </div>
          <div style={{ color: 'var(--text-2)' }}>
            Tere <span className="font-bold tnum">{formatAmount(findOwner('Tere')?.spent ?? 0, 'IDR')}</span>
          </div>
        </div>
      </Surface>

      <Surface className="mt-2.5">
        <div className="text-[12.5px] font-bold">Net worth</div>
        <div className="mt-0.5 text-[10.5px]" style={{ color: 'var(--text-3)' }}>
          Reflects current balances and live prices — not the period selected above.
        </div>
        <div className="mt-3">
          <BarChart
            height={130}
            data={comparison.map((c) => ({
              label: c.owner,
              values: [{ value: Math.max(0, c.netWorthIdr), color: c.owner === 'Bas' ? BAS_COLOR : TERE_COLOR }],
            }))}
          />
        </div>
        <div className="mt-3 flex justify-between text-[11.5px]">
          <div style={{ color: 'var(--text-2)' }}>
            Bas <span className="font-bold tnum">{formatAmount(findOwner('Bas')?.netWorthIdr ?? 0, 'IDR')}</span>
          </div>
          <div style={{ color: 'var(--text-2)' }}>
            Tere <span className="font-bold tnum">{formatAmount(findOwner('Tere')?.netWorthIdr ?? 0, 'IDR')}</span>
          </div>
        </div>
      </Surface>

      <div className="mt-6 text-center text-[10.5px]" style={{ color: 'var(--text-3)' }}>
        Figures computed live from your ledger, budgets, holdings and monthly snapshots.
      </div>

      {dive && activeBucket && (
        <CategoryDeepDivePanel
          dive={dive}
          activeBucket={activeBucket}
          onClose={() => setOpenCategory(null)}
          onSeeTxns={handleSeeTxns}
          onAdjustBudget={handleAdjustBudget}
        />
      )}
    </Screen>
  )
}

const ASSET_COLORS: Record<string, string> = {
  Gold: '#F6CE45',
  Stocks: '#60A5FA',
  Reksadana: '#2DD4BF',
  Crypto: '#B44CF6',
  Bonds: '#F59E0B',
}

const CURRENCY_COLOR: Record<string, string> = {
  IDR: '#B44CF6',
  USD: '#60A5FA',
  JPY: '#F6CE45',
  SGD: '#2DD4BF',
  CNY: '#F472B6',
}

function assetColor(assetClass: string): string {
  return ASSET_COLORS[assetClass] ?? '#8E8E99'
}

/**
 * Category deep-dive: a right-side drawer at `lg+` ("opens beside the page content"), a bottom
 * sheet below `lg`. Closes on Esc, backdrop click, or the explicit close button — it does not
 * trap focus away from the rest of the page.
 */
function CategoryDeepDivePanel({
  dive,
  activeBucket,
  onClose,
  onSeeTxns,
  onAdjustBudget,
}: {
  dive: CategoryDeepDive
  activeBucket: TrendBucket
  onClose: () => void
  onSeeTxns: () => void
  onAdjustBudget: () => void
}) {
  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div
        className="fixed inset-x-0 bottom-0 z-50 flex max-h-[85vh] flex-col overflow-y-auto rounded-t-[24px] border-t p-5 lg:inset-y-0 lg:right-0 lg:left-auto lg:bottom-auto lg:h-full lg:w-[380px] lg:max-h-none lg:rounded-t-none lg:rounded-l-[24px] lg:border-t-0 lg:border-l"
        style={{ background: 'var(--surface)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-dropdown)' }}
        role="dialog"
        aria-label={`${dive.name} deep dive`}
      >
        <div className="flex items-start gap-3">
          <CategoryIcon icon={iconForCategory(dive.name)} color={dive.color} size={38} />
          <div className="flex-1">
            <div className="text-[16px] font-extrabold">{dive.name}</div>
            <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-3)' }}>
              deep dive · {activeBucket.rangeLabel}
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
            style={{ background: 'var(--track)', color: 'var(--text-2)' }}
            aria-label="Close"
          >
            <X size={15} strokeWidth={2} />
          </button>
        </div>

        <div className="mt-4 flex gap-2">
          <div className="flex-1 rounded-[14px] p-2.5" style={{ background: 'var(--surface-2)' }}>
            <div className="text-[10px]" style={{ color: 'var(--text-3)' }}>
              {activeBucket.label}
            </div>
            <div className="mt-0.5 truncate text-[13px] font-extrabold tnum">{formatAmount(dive.amount, 'IDR')}</div>
          </div>
          <div className="flex-1 rounded-[14px] p-2.5" style={{ background: 'var(--surface-2)' }}>
            <div className="text-[10px]" style={{ color: 'var(--text-3)' }}>
              share
            </div>
            <div className="mt-0.5 text-[13px] font-extrabold tnum">{dive.share.toFixed(0)}%</div>
          </div>
          <div className="flex-1 rounded-[14px] p-2.5" style={{ background: 'var(--surface-2)' }}>
            <div className="text-[10px]" style={{ color: 'var(--text-3)' }}>
              vs prior
            </div>
            <div className="mt-0.5 text-[13px] font-extrabold tnum" style={{ color: deltaColor(dive.deltaPct) }}>
              {deltaLabel(dive.deltaPct)}
            </div>
          </div>
        </div>

        <div className="mt-4 text-[11px] font-bold uppercase tracking-[0.8px]" style={{ color: 'var(--text-3)' }}>
          Trend
        </div>
        <div className="mt-2">
          <BarChart
            height={64}
            data={dive.sparkline.map((v, i) => ({
              label: '',
              values: [{ value: v, color: i === dive.sparkline.length - 1 ? dive.color : 'var(--track)' }],
            }))}
          />
        </div>

        <div className="mt-4 text-[11px] font-bold uppercase tracking-[0.8px]" style={{ color: 'var(--text-3)' }}>
          Top merchants
        </div>
        <div className="mt-2 flex flex-col">
          {dive.merchants.length === 0 && (
            <div className="py-2 text-[11.5px]" style={{ color: 'var(--text-3)' }}>
              No transactions in this period.
            </div>
          )}
          {dive.merchants.map((m, i) => (
            <div
              key={m.name}
              className="flex items-center gap-2.5 py-2"
              style={i < dive.merchants.length - 1 ? { borderBottom: '1px solid var(--border)' } : undefined}
            >
              <div className="flex-1 truncate text-[11.5px] font-semibold">{m.name}</div>
              <div className="tnum text-[10.5px]" style={{ color: 'var(--text-3)' }}>
                {m.count}×
              </div>
              <div className="tnum text-[11.5px] font-bold">{formatAmount(m.total, 'IDR')}</div>
            </div>
          ))}
        </div>

        <div className="mt-4 flex gap-2">
          <button
            onClick={onSeeTxns}
            className="flex-1 rounded-full border py-3 text-[11.5px] font-bold"
            style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
          >
            See {dive.txnCount} txns
          </button>
          <button
            onClick={onAdjustBudget}
            className="flex-1 rounded-full py-3 text-[11.5px] font-bold text-white"
            style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
          >
            Adjust budget
          </button>
        </div>
      </div>
    </>
  )
}
