import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Screen, Surface } from '../components/Screen'
import { BackBar } from '../components/TopBar'
import { OwnerFilter, type Owner } from '../components/OwnerFilter'
import { ProgressBar } from '../components/ProgressBar'
import { BarChart } from '../components/charts/BarChart'
import { LineChart } from '../components/charts/LineChart'
import { DonutChart } from '../components/charts/DonutChart'
import { EmptyChartState } from '../components/charts/common'
import { formatAmount } from '../data/currency'
import type { Account, Transaction, Holding, BudgetCategory } from '../data/mockData'
import type { Snapshot } from '../data/snapshots'
import { useCollection } from '../data/useCollection'
import { liveInputs } from '../data/aggregates'
import { matchesOwner } from '../data/derive'
import { usePrices } from '../data/PricesContext'
import { spendingTrend, categoryBreakdown, budgetPerformance, portfolioAllocation, netWorthTrend, ownerComparison } from '../data/analysis'

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const INCOME_COLOR = '#34D399'
const SPEND_COLOR = '#F87171'
const BAS_COLOR = '#B44CF6'
const TERE_COLOR = '#F472B6'

function shortMonthLabel(monthKey: string): string {
  const m = Number(monthKey.split('-')[1])
  return MONTH_LABELS[m - 1] ?? monthKey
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
  usePrices() // subscribe so the page re-renders when live prices refresh
  const { fx, cryptoUsd } = liveInputs()

  const [owner, setOwner] = useState<Owner>('All')

  const location = useLocation()
  useEffect(() => {
    if (!location.hash) return
    const id = location.hash.slice(1)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [location.hash])

  const now = new Date()
  const year = now.getFullYear()
  const month0 = now.getMonth()

  const ownedHoldings = owner === 'All' ? holdings : holdings.filter((h) => h.owner === owner)
  const ownedTxns = txns.filter((t) => matchesOwner(t, owner))

  // Section 1: spending
  const trend = spendingTrend(ownedTxns, fx, 6, now)
  const categories = categoryBreakdown(ownedTxns, fx, year, month0)
  const categoryTotal = categories.reduce((s, c) => s + c.amount, 0)

  // Section 2: budgets
  const budgetPerf = budgetPerformance(budgets, ownedTxns, fx, year, month0)

  // Section 3: portfolio & growth
  const allocation = portfolioAllocation(ownedHoldings, fx, cryptoUsd)
  const nwTrend = netWorthTrend(snapshots)
  const latestSnapshot = nwTrend[nwTrend.length - 1]

  // Section 4: Bas vs Tere (unfiltered — comparison of both people)
  const comparison = ownerComparison(accounts, holdings, txns, fx, cryptoUsd, year, month0)
  const findOwner = (o: string) => comparison.find((c) => c.owner === o)

  return (
    <Screen wide>
      <BackBar title="Analysis" />
      <OwnerFilter value={owner} onChange={setOwner} />

      {/* Section 1: spending */}
      <SectionTitle>
        <span id="cash">Spending</span>
      </SectionTitle>
      <Surface className="mt-2">
        <div className="text-[12.5px] font-bold">Income vs spend · last 6 months</div>
        <div className="mt-3">
          <BarChart
            height={160}
            data={trend.map((t) => ({
              label: t.label,
              values: [
                { value: t.income, color: INCOME_COLOR },
                { value: t.spent, color: SPEND_COLOR },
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
          centerSub="this month"
        />
        <div className="w-full flex-1">
          <div className="text-[12.5px] font-bold">By category · this month</div>
          {categories.length === 0 && (
            <div className="mt-3 text-[11.5px]" style={{ color: 'var(--text-3)' }}>
              No spending recorded this month yet.
            </div>
          )}
          <div className="mt-2 flex flex-col gap-2">
            {categories.slice(0, 6).map((c) => (
              <div key={c.name} className="flex items-center gap-2 text-[11.5px]">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.color }} />
                <div className="flex-1" style={{ color: 'var(--text-2)' }}>
                  {c.name}
                </div>
                <div className="tnum font-semibold">{formatAmount(c.amount, 'IDR')}</div>
                <div className="w-10 text-right tnum" style={{ color: 'var(--text-3)' }}>
                  {c.share.toFixed(0)}%
                </div>
              </div>
            ))}
          </div>
        </div>
      </Surface>

      {/* Section 2: budget performance */}
      <SectionTitle>Budget performance</SectionTitle>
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
        <div className="text-[12.5px] font-bold">Net worth trend</div>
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
                  { points: nwTrend.map((t) => ({ x: shortMonthLabel(t.month), y: t.netWorthIdr })), color: BAS_COLOR },
                  { points: nwTrend.map((t) => ({ x: shortMonthLabel(t.month), y: t.portfolioIdr })), color: INCOME_COLOR },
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
      <SectionTitle>
        <span id="networth">Bas vs Tere</span>
      </SectionTitle>
      <Surface className="mt-2">
        <div className="text-[12.5px] font-bold">This month spending</div>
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

function assetColor(assetClass: string): string {
  return ASSET_COLORS[assetClass] ?? '#8E8E99'
}
