import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Screen, Surface } from '../components/Screen'
import { formatAmount } from '../data/currency'
import { useCollection } from '../data/useCollection'
import { toIdr } from '../data/derive'
import { liveInputs } from '../data/aggregates'
import { usePrices } from '../data/PricesContext'
import {
  monthEvents,
  monthRollup,
  sortSubscriptionsByCadence,
  type RecurringEvent,
  type RecurringEventKind,
  type MonthRollup,
} from '../data/recurring'
import type { Subscription, IncomeEntry, Account, Transaction } from '../data/mockData'

const KIND_COLOR: Record<RecurringEventKind, string> = {
  income: '#34D399',
  subscription: '#B44CF6',
  bill: '#F59E0B',
}

const KIND_LABEL: Record<RecurringEventKind, string> = {
  income: 'income',
  subscription: 'subscription',
  bill: 'bill due',
}

function monthYearLabel(year: number, month0: number): string {
  return new Date(year, month0, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

function eventAmountLabel(e: RecurringEvent): string {
  const amount = formatAmount(e.amount, e.currency)
  return e.kind === 'income' ? `+${amount}` : amount
}

interface CalendarCell {
  year: number
  month0: number
  day: number
  inMonth: boolean
}

/** Mon-first grid of full weeks spanning the month, with leading/trailing days from adjacent months. */
function buildCalendarGrid(year: number, month0: number): CalendarCell[] {
  const firstWeekday = (new Date(year, month0, 1).getDay() + 6) % 7 // 0 = Monday
  const daysInThisMonth = new Date(year, month0 + 1, 0).getDate()
  const totalCells = Math.ceil((firstWeekday + daysInThisMonth) / 7) * 7
  const cells: CalendarCell[] = []
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(year, month0, 1 + (i - firstWeekday))
    cells.push({ year: d.getFullYear(), month0: d.getMonth(), day: d.getDate(), inMonth: d.getMonth() === month0 })
  }
  return cells
}

function isoOf(c: CalendarCell): string {
  return `${c.year}-${String(c.month0 + 1).padStart(2, '0')}-${String(c.day).padStart(2, '0')}`
}

export function Recurring() {
  usePrices() // subscribe so IDR-equivalents re-derive when live FX refreshes
  const { fx } = liveInputs()
  const { items: subscriptions } = useCollection<Subscription>('subscription')
  const { items: income } = useCollection<IncomeEntry>('income')
  const { items: accounts } = useCollection<Account>('account')
  const { items: transactions } = useCollection<Transaction>('transaction')

  const now = useMemo(() => new Date(), [])
  const [cursor, setCursor] = useState(() => ({ year: now.getFullYear(), month0: now.getMonth() }))

  function shiftMonth(delta: number) {
    setCursor((c) => {
      const total = c.year * 12 + c.month0 + delta
      return { year: Math.floor(total / 12), month0: ((total % 12) + 12) % 12 }
    })
  }

  const events = useMemo(
    () => monthEvents(cursor.year, cursor.month0, { subscriptions, income, accounts, transactions }, now),
    [cursor, subscriptions, income, accounts, transactions, now],
  )
  const rollup = useMemo(() => monthRollup(events, fx), [events, fx])
  const sortedSubs = useMemo(() => sortSubscriptionsByCadence(subscriptions, fx), [subscriptions, fx])
  const committed = rollup.fixedBills + rollup.subscriptionsTotal + rollup.cardDue

  return (
    <Screen wideOnDesktop>
      {/* --- Mobile layout (< lg) --- */}
      <div className="lg:hidden">
        <MobileRecurring
          year={cursor.year}
          month0={cursor.month0}
          onShift={shiftMonth}
          events={events}
          rollup={rollup}
          committed={committed}
          sortedSubs={sortedSubs}
          fx={fx}
        />
      </div>

      {/* --- Desktop calendar (D4, lg+) --- */}
      <div className="hidden lg:block">
        <DesktopRecurring
          year={cursor.year}
          month0={cursor.month0}
          onShift={shiftMonth}
          events={events}
          rollup={rollup}
          committed={committed}
          sortedSubs={sortedSubs}
          fx={fx}
          today={now}
        />
      </div>
    </Screen>
  )
}

interface SharedProps {
  year: number
  month0: number
  onShift: (delta: number) => void
  events: RecurringEvent[]
  rollup: MonthRollup
  committed: number
  sortedSubs: Subscription[]
  fx: ReturnType<typeof liveInputs>['fx']
}

function StatStrip({ rollup, committed }: { rollup: MonthRollup; committed: number }) {
  const stats = [
    { label: 'committed', value: formatAmount(Math.round(committed), 'IDR') },
    {
      label: 'free cash',
      value: formatAmount(Math.round(rollup.freeAfterCommitments), 'IDR'),
      // A shortfall (commitments exceeding income) must render as a loss, not green (I11).
      color: rollup.freeAfterCommitments >= 0 ? 'var(--text-pos)' : 'var(--text-neg)',
    },
    { label: 'subs count', value: String(rollup.subscriptionsCount) },
  ]
  return (
    <Surface className="!py-3.5">
      <div className="grid grid-cols-3">
        {stats.map((s, i) => (
          <Stat key={s.label} {...s} last={i === stats.length - 1} />
        ))}
      </div>
    </Surface>
  )
}

function Stat({ label, value, color, last }: { label: string; value: string; color?: string; last?: boolean }) {
  return (
    <div className="px-3.5 text-center" style={!last ? { borderRight: '1px solid var(--border)' } : undefined}>
      <div className="text-[10.5px] font-semibold uppercase tracking-[0.6px]" style={{ color: 'var(--text-3)' }}>
        {label}
      </div>
      <div className="mt-1 text-[16px] font-extrabold tnum" style={color ? { color } : undefined}>
        {value}
      </div>
    </div>
  )
}

function CommitmentsCard({ year, month0, rollup }: { year: number; month0: number; rollup: MonthRollup }) {
  const monthName = new Date(year, month0, 1).toLocaleDateString('en-GB', { month: 'long' })
  return (
    <Surface>
      <div className="text-[13px] font-extrabold">{monthName} commitments</div>
      <div className="mt-3 flex flex-col gap-2.5 text-[11.5px]">
        <div className="flex justify-between">
          <span style={{ color: 'var(--text-3)' }}>recurring income</span>
          <b className="tnum" style={{ color: 'var(--text-pos)' }}>
            +{formatAmount(Math.round(rollup.recurringIncome), 'IDR')}
          </b>
        </div>
        <div className="flex justify-between">
          <span style={{ color: 'var(--text-3)' }}>fixed bills</span>
          <b className="tnum" style={{ color: 'var(--text-neg)' }}>
            −{formatAmount(Math.round(rollup.fixedBills), 'IDR')}
          </b>
        </div>
        <div className="flex justify-between">
          {/* Calendar cash-out for the viewed month — an annual/quarterly renewal counts its full
              amount here, unlike the monthly-equivalent run-rate shown on /subscriptions and
              /summary (see I5). Label makes clear this is what's actually due this month. */}
          <span style={{ color: 'var(--text-3)' }}>subscriptions due this month ({rollup.subscriptionsCount})</span>
          <b className="tnum" style={{ color: 'var(--text-neg)' }}>
            −{formatAmount(Math.round(rollup.subscriptionsTotal), 'IDR')}
          </b>
        </div>
        <div className="flex justify-between">
          <span style={{ color: 'var(--text-3)' }}>card due{rollup.cardDueDate ? ` ${shortDate(rollup.cardDueDate)}` : ''}</span>
          <b className="tnum" style={{ color: '#F59E0B' }}>
            −{formatAmount(Math.round(rollup.cardDue), 'IDR')}
          </b>
        </div>
        <div
          className="flex justify-between pt-2.5"
          style={{ borderTop: '1px solid var(--border)' }}
        >
          <span className="font-bold" style={{ color: 'var(--text-2)' }}>
            free after commitments
          </span>
          <b className="text-[13px] tnum">{formatAmount(Math.round(rollup.freeAfterCommitments), 'IDR')}</b>
        </div>
      </div>
    </Surface>
  )
}

function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** Human label for the cadences actually present among a set of subscriptions, e.g. "quarterly",
 *  "annual", "quarterly & annual" — never a hardcoded cadence that might not match what's hidden. */
function cadenceLabel(subs: Subscription[]): string {
  const cadences = [...new Set(subs.map((s) => s.cadence))]
  const order: Record<Subscription['cadence'], number> = { monthly: 0, quarterly: 1, annual: 2 }
  cadences.sort((a, b) => order[a] - order[b])
  return cadences.join(' & ')
}

function SubscriptionsByCadenceCard({ sortedSubs, fx }: { sortedSubs: Subscription[]; fx: SharedProps['fx'] }) {
  const [expanded, setExpanded] = useState(false)
  const visible = expanded ? sortedSubs : sortedSubs.slice(0, 4)
  const hidden = sortedSubs.slice(visible.length)
  const hiddenCount = hidden.length

  return (
    <Surface>
      <div className="flex items-baseline justify-between">
        <div className="text-[13px] font-extrabold">Subscriptions</div>
        <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
          by cadence
        </div>
      </div>
      {sortedSubs.length === 0 && (
        <div className="mt-3 text-[11.5px]" style={{ color: 'var(--text-3)' }}>
          No subscriptions yet.
        </div>
      )}
      <div className="mt-2.5 flex flex-col">
        {visible.map((s, i) => (
          <div
            key={s.id}
            className="flex items-center gap-2.5 py-2.5"
            style={i < visible.length - 1 ? { borderBottom: '1px solid var(--border)' } : undefined}
          >
            <div
              className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold"
              style={{ background: `${s.color}24`, color: s.color }}
            >
              {s.initial}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[11.5px] font-semibold">{s.name}</div>
              <div className="text-[9.5px]" style={{ color: 'var(--text-3)' }}>
                {s.cadence} · {s.owner}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-[11.5px] font-bold tnum">{formatAmount(s.amount, s.currency)}</div>
              {s.currency !== 'IDR' && (
                <div className="text-[9px] tnum" style={{ color: 'var(--text-3)' }}>
                  ≈ {formatAmount(Math.round(toIdr(s.amount, s.currency, fx)), 'IDR')}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      {hiddenCount > 0 && (
        <button
          onClick={() => setExpanded(true)}
          className="mt-2.5 text-[10.5px] font-semibold"
          style={{ color: 'var(--accent-link)' }}
        >
          {hiddenCount} more · {cadenceLabel(hidden)}
        </button>
      )}
    </Surface>
  )
}

function Legend() {
  return (
    <div className="flex items-center gap-3.5 text-[10.5px]" style={{ color: 'var(--text-3)' }}>
      {(['income', 'subscription', 'bill'] as RecurringEventKind[]).map((k) => (
        <div key={k} className="flex items-center gap-1.5">
          <div className="h-2 w-2 rounded-full" style={{ background: KIND_COLOR[k] }} />
          {KIND_LABEL[k]}
        </div>
      ))}
    </div>
  )
}

function MonthNav({ year, month0, onShift }: { year: number; month0: number; onShift: (delta: number) => void }) {
  return (
    <div
      className="flex items-center gap-2 rounded-full border px-2.5 py-2"
      style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
    >
      <button
        onClick={() => onShift(-1)}
        aria-label="Previous month"
        className="flex h-7 w-7 items-center justify-center rounded-full"
        style={{ color: 'var(--text-2)' }}
      >
        <ChevronLeft size={14} strokeWidth={2.2} />
      </button>
      <div className="min-w-[92px] text-center text-[12px] font-bold tnum">{monthYearLabel(year, month0)}</div>
      <button
        onClick={() => onShift(1)}
        aria-label="Next month"
        className="flex h-7 w-7 items-center justify-center rounded-full"
        style={{ color: 'var(--text-2)' }}
      >
        <ChevronRight size={14} strokeWidth={2.2} />
      </button>
    </div>
  )
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MAX_CHIPS_PER_DAY = 2

function DesktopRecurring({ year, month0, onShift, events, rollup, committed, sortedSubs, fx, today }: SharedProps & { today: Date }) {
  const grid = useMemo(() => buildCalendarGrid(year, month0), [year, month0])
  const eventsByDay = useMemo(() => {
    const map = new Map<string, RecurringEvent[]>()
    for (const e of events) {
      if (!map.has(e.date)) map.set(e.date, [])
      map.get(e.date)!.push(e)
    }
    return map
  }, [events])
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[24px] font-extrabold tracking-[-0.4px]">Recurring & bills</div>
          <div className="mt-0.5 text-[12px]" style={{ color: 'var(--text-3)' }}>
            renewals, paydays and card due dates in one month view
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Legend />
          <MonthNav year={year} month0={month0} onShift={onShift} />
        </div>
      </div>

      <div className="mt-4">
        <StatStrip rollup={rollup} committed={committed} />
      </div>

      <div className="mt-4 grid items-start gap-3.5" style={{ gridTemplateColumns: '1fr 320px' }}>
        <Surface>
          <div
            className="grid grid-cols-7 gap-2 pb-2.5 text-[10.5px] font-bold tracking-[0.5px] uppercase"
            style={{ color: 'var(--text-3)' }}
          >
            {WEEKDAY_LABELS.map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {grid.map((c) => {
              const iso = isoOf(c)
              const dayEvents = eventsByDay.get(iso) ?? []
              const isToday = c.inMonth && iso === todayIso
              return (
                <div
                  key={iso}
                  className="min-h-[86px] rounded-[14px] border p-2"
                  style={
                    isToday
                      ? { background: 'rgba(180,76,246,.1)', borderColor: '#B44CF6', borderWidth: 1.5 }
                      : c.inMonth
                        ? { background: 'var(--surface-2)', borderColor: 'var(--border)' }
                        : { background: 'transparent', borderColor: 'var(--border)', opacity: 0.4 }
                  }
                >
                  <div className="flex items-center justify-between">
                    <div className="text-[11px] font-bold tnum" style={{ color: c.inMonth ? 'var(--text-2)' : 'var(--text-3)' }}>
                      {c.day}
                    </div>
                    {isToday && (
                      <div className="rounded px-1 py-0.5 text-[8px] font-extrabold text-white" style={{ background: '#B44CF6' }}>
                        TODAY
                      </div>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-col gap-1">
                    {dayEvents.slice(0, MAX_CHIPS_PER_DAY).map((e, i) => (
                      <div
                        key={i}
                        className="rounded-[5px] px-1.5 py-1 text-[9.5px] leading-[1.3] font-semibold"
                        style={{ background: `${KIND_COLOR[e.kind]}24`, borderLeft: `2px solid ${KIND_COLOR[e.kind]}` }}
                        title={`${e.label} · ${eventAmountLabel(e)}`}
                      >
                        <div className="truncate">{e.label}</div>
                        <div className="tnum" style={{ color: KIND_COLOR[e.kind] }}>
                          {eventAmountLabel(e)}
                        </div>
                      </div>
                    ))}
                    {dayEvents.length > MAX_CHIPS_PER_DAY && (
                      <div className="text-[9px] font-semibold" style={{ color: 'var(--text-3)' }}>
                        +{dayEvents.length - MAX_CHIPS_PER_DAY} more
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </Surface>

        <div className="flex flex-col gap-3.5">
          <CommitmentsCard year={year} month0={month0} rollup={rollup} />
          <SubscriptionsByCadenceCard sortedSubs={sortedSubs} fx={fx} />
        </div>
      </div>
    </div>
  )
}

function MobileRecurring({ year, month0, onShift, events, rollup, committed, sortedSubs, fx }: SharedProps) {
  const groups = useMemo(() => {
    const map = new Map<string, RecurringEvent[]>()
    for (const e of events) {
      if (!map.has(e.date)) map.set(e.date, [])
      map.get(e.date)!.push(e)
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [events])

  return (
    <div>
      <div className="flex items-center justify-between">
        <div className="text-[18px] font-extrabold">Recurring & bills</div>
        <MonthNav year={year} month0={month0} onShift={onShift} />
      </div>
      <div className="mt-2">
        <Legend />
      </div>

      <div className="mt-3.5">
        <StatStrip rollup={rollup} committed={committed} />
      </div>

      <div className="mt-3.5 flex flex-col gap-3.5">
        <CommitmentsCard year={year} month0={month0} rollup={rollup} />
        <SubscriptionsByCadenceCard sortedSubs={sortedSubs} fx={fx} />
      </div>

      <div className="mt-5 text-[12px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
        This month's events
      </div>
      {groups.length === 0 && (
        <div className="mt-8 text-center text-[13px]" style={{ color: 'var(--text-3)' }}>
          Nothing recurring this month.
        </div>
      )}
      {groups.map(([date, dayEvents]) => (
        <div key={date} className="mt-3">
          <div className="text-[11px] font-bold" style={{ color: 'var(--text-3)' }}>
            {shortDate(date)}
          </div>
          <Surface className="mt-1.5 !px-[18px] !py-1">
            {dayEvents.map((e, i) => (
              <div
                key={i}
                className="flex items-center gap-3 py-3"
                style={i < dayEvents.length - 1 ? { borderBottom: '1px solid var(--border)' } : undefined}
              >
                <div className="h-2 w-2 shrink-0 rounded-full" style={{ background: KIND_COLOR[e.kind] }} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold">{e.label}</div>
                  <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
                    {KIND_LABEL[e.kind]}
                    {e.owner ? ` · ${e.owner}` : ''}
                  </div>
                </div>
                <div className="shrink-0 text-[13px] font-semibold tnum" style={{ color: KIND_COLOR[e.kind] }}>
                  {eventAmountLabel(e)}
                </div>
              </div>
            ))}
          </Surface>
        </div>
      ))}
    </div>
  )
}
