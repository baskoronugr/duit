import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, TrendingUp, TrendingDown } from 'lucide-react'
import { Screen, Surface } from '../components/Screen'
import { BackBar } from '../components/TopBar'
import { formatAmount } from '../data/currency'
import type { Transaction, BudgetCategory } from '../data/mockData'
import { useCollection } from '../data/useCollection'
import { monthTotals } from '../data/derive'
import { monthlySpending, liveInputs } from '../data/aggregates'
import { usePrices } from '../data/PricesContext'

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const INCOME_COLOR = '#34D399'
const SPEND_COLOR = '#F87171'

function StatTile({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="flex-1 rounded-[16px] p-3.5" style={{ background: 'var(--surface-2)' }}>
      <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
        {label}
      </div>
      <div className="mt-1 text-[15px] font-extrabold tnum" style={{ color: color ?? 'var(--text)' }}>
        {value}
      </div>
    </div>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-6 text-[12px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
      {children}
    </div>
  )
}

interface MonthRow {
  month0: number
  income: number
  spent: number
  net: number
}

function MonthBar({ row, maxValue }: { row: MonthRow; maxValue: number }) {
  // Guard against divide-by-zero: when maxValue is 0 (no txns at all yet for
  // the year), every bar renders at 0 height instead of NaN%/Infinity%.
  const incomePct = maxValue > 0 ? (row.income / maxValue) * 100 : 0
  const spentPct = maxValue > 0 ? (row.spent / maxValue) * 100 : 0
  const netColor = row.net >= 0 ? INCOME_COLOR : SPEND_COLOR

  return (
    <div
      className="flex items-center gap-3 py-3"
      style={{ borderBottom: '1px solid var(--border)' }}
    >
      <div className="w-9 shrink-0 text-[11.5px] font-semibold" style={{ color: 'var(--text-2)' }}>
        {MONTH_LABELS[row.month0]}
      </div>
      <div className="flex-1">
        <div className="flex h-2.5 items-end gap-1">
          <div className="flex-1 overflow-hidden rounded-full" style={{ background: 'var(--track)', height: 6 }}>
            <div className="h-full rounded-full" style={{ width: `${incomePct}%`, background: INCOME_COLOR }} />
          </div>
          <div className="flex-1 overflow-hidden rounded-full" style={{ background: 'var(--track)', height: 6 }}>
            <div className="h-full rounded-full" style={{ width: `${spentPct}%`, background: SPEND_COLOR }} />
          </div>
        </div>
        <div className="mt-1 flex justify-between text-[9.5px] tnum" style={{ color: 'var(--text-3)' }}>
          <span style={{ color: INCOME_COLOR }}>{formatAmount(row.income, 'IDR')}</span>
          <span style={{ color: SPEND_COLOR }}>{formatAmount(row.spent, 'IDR')}</span>
        </div>
      </div>
      <div className="w-[92px] shrink-0 text-right text-[11.5px] font-bold tnum" style={{ color: netColor }}>
        {row.net >= 0 ? '+' : ''}
        {formatAmount(row.net, 'IDR')}
      </div>
    </div>
  )
}

export function Reports() {
  const { items: txns } = useCollection<Transaction>('transaction')
  const { items: budgets } = useCollection<BudgetCategory>('budget')
  usePrices() // re-render on live price refresh, same as Summary
  const { fx } = liveInputs()

  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())

  const rows: MonthRow[] = useMemo(() => {
    return Array.from({ length: 12 }, (_, month0) => {
      const { spent, income } = monthTotals(txns, year, month0, fx)
      return { month0, income, spent, net: income - spent }
    })
    // fx is a fresh object each render (liveInputs()); keying on its identity
    // would recompute every render for no reason, so we depend on txns/year only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txns, year])

  const maxMonthly = rows.reduce((m, r) => Math.max(m, r.income, r.spent), 0)

  const yearIncome = rows.reduce((s, r) => s + r.income, 0)
  const yearSpent = rows.reduce((s, r) => s + r.spent, 0)
  const yearNet = yearIncome - yearSpent

  const thisMonth = monthlySpending(txns, budgets, fx, now.getFullYear(), now.getMonth())
  const topCategories = thisMonth.breakdown.slice(0, 6)

  return (
    <Screen>
      <BackBar title="Reports" />

      {/* Year switcher */}
      <div className="mt-4 flex items-center justify-between">
        <button
          onClick={() => setYear((y) => y - 1)}
          className="flex h-9 w-9 items-center justify-center rounded-full border"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
          aria-label="Previous year"
        >
          <ChevronLeft size={16} strokeWidth={2} />
        </button>
        <div className="text-[15px] font-extrabold tnum">{year}</div>
        <button
          onClick={() => setYear((y) => y + 1)}
          className="flex h-9 w-9 items-center justify-center rounded-full border"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
          aria-label="Next year"
        >
          <ChevronRight size={16} strokeWidth={2} />
        </button>
      </div>

      {/* Year totals */}
      <div className="mt-3 flex gap-2.5">
        <StatTile label="Income" value={formatAmount(yearIncome, 'IDR')} color={INCOME_COLOR} />
        <StatTile label="Spending" value={formatAmount(yearSpent, 'IDR')} color={SPEND_COLOR} />
        <StatTile
          label="Net"
          value={`${yearNet >= 0 ? '+' : ''}${formatAmount(yearNet, 'IDR')}`}
          color={yearNet >= 0 ? INCOME_COLOR : SPEND_COLOR}
        />
      </div>

      {/* Monthly breakdown */}
      <SectionTitle>Month by month</SectionTitle>
      <Surface className="mt-2 !px-[18px] !py-1">
        <div className="flex items-center gap-3 pt-2 pb-1 text-[9.5px] uppercase tracking-[0.5px]" style={{ color: 'var(--text-3)' }}>
          <div className="w-9 shrink-0" />
          <div className="flex-1 flex items-center gap-1.5">
            <span style={{ color: INCOME_COLOR }}>Income</span>
            <span>vs</span>
            <span style={{ color: SPEND_COLOR }}>Spending</span>
          </div>
          <div className="w-[92px] shrink-0 text-right">Net</div>
        </div>
        {rows.map((row, i) => (
          <div key={row.month0} style={i === rows.length - 1 ? { borderBottom: 'none' } : undefined}>
            <MonthBar row={row} maxValue={maxMonthly} />
          </div>
        ))}
      </Surface>

      {/* This month by category */}
      <SectionTitle>This month by category</SectionTitle>
      <Surface className="mt-2 !px-[18px] !py-1">
        {topCategories.length === 0 && (
          <div className="py-4 text-center text-[12px]" style={{ color: 'var(--text-3)' }}>
            No spending recorded this month yet.
          </div>
        )}
        {topCategories.map((c, i) => (
          <div
            key={c.name}
            className="flex items-center gap-3 py-3"
            style={i < topCategories.length - 1 ? { borderBottom: '1px solid var(--border)' } : undefined}
          >
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
            <div className="flex-1 text-[12.5px] font-semibold">{c.name}</div>
            <div className="text-right">
              <div className="text-[12.5px] font-bold tnum">{formatAmount(c.amount, 'IDR')}</div>
              <div className="text-[10px] tnum" style={{ color: 'var(--text-3)' }}>
                {c.percent}%
              </div>
            </div>
          </div>
        ))}
      </Surface>

      <div className="mt-6 flex items-center justify-center gap-1.5 text-center text-[10.5px]" style={{ color: 'var(--text-3)' }}>
        {yearNet >= 0 ? <TrendingUp size={13} color={INCOME_COLOR} /> : <TrendingDown size={13} color={SPEND_COLOR} />}
        Figures computed live from your transaction ledger.
      </div>
    </Screen>
  )
}
