import { useState, useMemo, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Search, SlidersHorizontal, X, Download, ChevronDown, ChevronLeft, ChevronRight, Check, Minus, Trash2 } from 'lucide-react'
import { Screen, Surface } from '../components/Screen'
import { OwnerFilter, type Owner } from '../components/OwnerFilter'
import { CategoryIcon } from '../components/CategoryIcon'
import { SharedBadge } from '../components/SharedBadge'
import { formatAmount } from '../data/currency'
import { useCollection } from '../data/useCollection'
import { monthTotals, iconForCategory, matchesOwner, toIdr } from '../data/derive'
import { putEntity, removeEntity } from '../data/db'
import { usePrices } from '../data/PricesContext'
import { liveInputs } from '../data/aggregates'
import { CATEGORIES } from '../data/categories'
import type { Account, Transaction } from '../data/mockData'
import {
  applyTransactionFilters,
  filteredSum,
  paginate,
  distinctMonths,
  monthYearLabel,
  countForOwner,
  countForOwnerInMonth,
  countForOwnerInDateRange,
  ownerChipLabel,
  selectionState,
  transactionsToCsv,
  matchesType,
  matchesCategory,
  matchesAccount,
  matchesSearch,
  type TransactionsTableFilters,
  type TypeFilterValue,
  type OwnerFilterValue,
  type SelectionState,
  type DateRangeFilter,
} from '../data/transactionsTable'

function dayLabel(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  const same = d.toDateString() === today.toDateString()
  const fmt = d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' })
  return same ? `Today · ${fmt}` : fmt
}

export function Transactions() {
  const navigate = useNavigate()
  usePrices() // subscribe so day subtotals re-derive when live FX refreshes
  const { fx } = liveInputs()
  const [owner, setOwner] = useState<Owner>('All')
  const { items, reload } = useCollection<Transaction>('transaction')
  const { items: accounts } = useCollection<Account>('account')

  // Mobile search + filter — reuses the same pure predicates as the desktop power-table
  // (data/transactionsTable.ts) rather than a second filter implementation.
  const [searchOpen, setSearchOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [mobileType, setMobileType] = useState<TypeFilterValue>('All')
  const [mobileCategory, setMobileCategory] = useState('All')
  const [mobileAccountId, setMobileAccountId] = useState('All')
  const hasActiveMobileFilters = mobileType !== 'All' || mobileCategory !== 'All' || mobileAccountId !== 'All'

  const filtered = useMemo(
    () =>
      items.filter(
        (t) =>
          matchesOwner(t, owner) &&
          matchesType(t, mobileType) &&
          matchesCategory(t, mobileCategory) &&
          matchesAccount(t, mobileAccountId) &&
          matchesSearch(t, search),
      ),
    [items, owner, mobileType, mobileCategory, mobileAccountId, search],
  )

  const now = useMemo(() => new Date(), [])
  const monthLabel = now.toLocaleDateString('en-GB', { month: 'long' })

  const totals = useMemo(() => monthTotals(filtered, now.getFullYear(), now.getMonth()), [filtered, now])

  const groups = useMemo(() => {
    const sorted = [...filtered].sort((a, b) => (a.date < b.date ? 1 : -1))
    const map = new Map<string, Transaction[]>()
    for (const t of sorted) {
      const key = t.date
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(t)
    }
    return [...map.entries()].map(([date, rows]) => ({
      date,
      label: dayLabel(date),
      // Convert each row to IDR before summing — rows in a day can mix currencies
      // (e.g. an IDR grocery run and a USD dinner), and raw amounts aren't comparable (I1).
      subtotal: filteredSum(rows, fx),
      rows,
    }))
  }, [filtered, fx])

  return (
    <Screen wideOnDesktop>
      {/* --- Mobile layout (unchanged below lg) --- */}
      <div className="lg:hidden">
        <div className="flex items-center justify-between">
          <div className="text-[18px] font-extrabold">Transactions</div>
          <div className="flex gap-2.5">
            <button
              onClick={() => setSearchOpen((s) => !s)}
              aria-label="Search transactions"
              aria-pressed={searchOpen}
              className="flex h-11 w-11 items-center justify-center rounded-full border"
              style={
                searchOpen
                  ? { background: 'rgba(180,76,246,.16)', borderColor: '#B44CF6', color: 'var(--text)' }
                  : { background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }
              }
            >
              <Search size={17} strokeWidth={1.8} />
            </button>
            <button
              onClick={() => setFiltersOpen((f) => !f)}
              aria-label="Filter transactions"
              aria-pressed={filtersOpen}
              className="flex h-11 w-11 items-center justify-center rounded-full border"
              style={
                filtersOpen || hasActiveMobileFilters
                  ? { background: 'rgba(180,76,246,.16)', borderColor: '#B44CF6', color: 'var(--text)' }
                  : { background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }
              }
            >
              <SlidersHorizontal size={17} strokeWidth={1.8} />
            </button>
          </div>
        </div>

        <OwnerFilter value={owner} onChange={setOwner} />

        {searchOpen && (
          <div
            className="mt-3 flex items-center gap-2 rounded-full border px-4 py-2.5"
            style={{ background: 'var(--surface)', borderColor: 'var(--border-strong)' }}
          >
            <Search size={15} strokeWidth={1.8} style={{ color: 'var(--text-3)' }} />
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search merchant, note, amount…"
              className="w-full bg-transparent text-[13px] outline-none"
              style={{ color: 'var(--text)' }}
            />
            {search && (
              <button onClick={() => setSearch('')} aria-label="Clear search">
                <X size={14} strokeWidth={2.2} style={{ color: 'var(--text-3)' }} />
              </button>
            )}
          </div>
        )}

        {filtersOpen && (
          <div className="mt-3 flex flex-wrap gap-2">
            <FilterSelect
              value={mobileType}
              onChange={setMobileType}
              options={[
                { value: 'All' as const, label: 'Type' },
                { value: 'expense' as const, label: 'Expense' },
                { value: 'income' as const, label: 'Income' },
                { value: 'transfer' as const, label: 'Transfer' },
              ]}
              active={mobileType !== 'All'}
            />
            <FilterSelect
              value={mobileCategory}
              onChange={setMobileCategory}
              options={[{ value: 'All', label: 'Category' }, ...CATEGORIES.map((c) => ({ value: c.name, label: c.name }))]}
              active={mobileCategory !== 'All'}
            />
            <FilterSelect
              value={mobileAccountId}
              onChange={setMobileAccountId}
              options={[{ value: 'All', label: 'Account' }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
              active={mobileAccountId !== 'All'}
            />
            {hasActiveMobileFilters && (
              <button
                onClick={() => {
                  setMobileType('All')
                  setMobileCategory('All')
                  setMobileAccountId('All')
                }}
                className="flex items-center gap-1 rounded-full border px-3 py-2 text-[11.5px] font-semibold"
                style={{ background: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-2)' }}
              >
                Clear <X size={12} strokeWidth={2.4} />
              </button>
            )}
          </div>
        )}

        <div className="mt-4 flex gap-2.5">
          <Surface className="flex-1 !rounded-[18px] !px-3.5 !py-3">
            <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
              Spent in {monthLabel}
            </div>
            <div className="mt-1 text-[15px] font-extrabold tnum" style={{ color: 'var(--text-neg)' }}>
              {formatAmount(-totals.spent, 'IDR')}
            </div>
          </Surface>
          <Surface className="flex-1 !rounded-[18px] !px-3.5 !py-3">
            <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
              Received
            </div>
            <div className="mt-1 text-[15px] font-extrabold tnum" style={{ color: 'var(--text-pos)' }}>
              +{formatAmount(totals.income, 'IDR')}
            </div>
          </Surface>
        </div>

        {groups.length === 0 && (
          <div className="mt-10 text-center text-[13px]" style={{ color: 'var(--text-3)' }}>
            No transactions yet. Tap <b>+</b> to add one.
          </div>
        )}

        {groups.map((g) => (
          <div key={g.date}>
            <div className="mt-5 flex items-baseline justify-between">
              <div className="text-[11.5px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
                {g.label}
              </div>
              <div className="text-[11px] tnum" style={{ color: 'var(--text-3)' }}>
                {g.subtotal >= 0 ? '+' : ''}
                {formatAmount(g.subtotal, 'IDR')}
              </div>
            </div>
            <Surface className="mt-2 !px-[18px] !py-1">
              {g.rows.map((t, i) => (
                <div
                  key={t.id}
                  onClick={() => navigate('/transactions/' + t.id + '/edit')}
                  className="flex cursor-pointer items-center gap-3 py-3"
                  style={i < g.rows.length - 1 ? { borderBottom: '1px solid var(--border)' } : undefined}
                >
                  <CategoryIcon icon={iconForCategory(t.category)} color={t.categoryColor} />
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <div className="truncate text-[13px] font-semibold">{t.merchant}</div>
                      {t.shared && <SharedBadge />}
                    </div>
                    <div className="truncate text-[11px]" style={{ color: 'var(--text-3)' }}>
                      {t.category} · {t.account}
                      {t.source !== 'manual' && (
                        <>
                          {' · '}
                          <span style={{ color: 'var(--accent-link)' }}>{t.source}</span>
                        </>
                      )}
                      {' · '}
                      {ownerChipLabel(t)}
                    </div>
                  </div>
                  <div
                    className="text-[13px] font-semibold tnum"
                    style={{ color: t.amount > 0 ? 'var(--text-pos)' : t.type === 'transfer' ? 'var(--text-2)' : 'var(--text-neg)' }}
                  >
                    {t.amount > 0 ? '+' : ''}
                    {formatAmount(t.amount, t.currency)}
                  </div>
                </div>
              ))}
            </Surface>
          </div>
        ))}
      </div>

      {/* --- Desktop power-table (D3, lg+) --- */}
      <div className="hidden lg:block">
        <DesktopTransactions txns={items} accounts={accounts} reload={reload} />
      </div>
    </Screen>
  )
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
}

/** Human label for an explicit `from`/`to` date-range filter, e.g. "20 Jun – 26 Jun 2026" or "1 Jul 2026" for a single day. */
function dateRangeLabel({ from, to }: DateRangeFilter): string {
  const fromD = new Date(from)
  const toD = new Date(to)
  if (from === to) return fromD.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  const sameYear = fromD.getFullYear() === toD.getFullYear()
  const fromLabel = fromD.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: sameYear ? undefined : 'numeric' })
  const toLabel = toD.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  return `${fromLabel} – ${toLabel}`
}

/** Small windowed page-number list around `current` (max 5 buttons) — presentational only. */
function pageWindow(current: number, count: number): number[] {
  const span = Math.min(5, count)
  let start = Math.max(1, current - Math.floor(span / 2))
  const end = Math.min(count, start + span - 1)
  start = Math.max(1, end - span + 1)
  const out: number[] = []
  for (let i = start; i <= end; i++) out.push(i)
  return out
}

function TableCheckbox({ state, onClick }: { state: SelectionState | boolean; onClick: (e: React.MouseEvent) => void }) {
  const checked = state === 'all' || state === true
  const indeterminate = state === 'some'
  return (
    <button
      onClick={onClick}
      className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border"
      style={
        checked || indeterminate
          ? { background: '#B44CF6', borderColor: '#B44CF6' }
          : { borderColor: 'var(--border-strong)', background: 'transparent' }
      }
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
    >
      {checked && <Check size={10} strokeWidth={3.5} color="#fff" />}
      {indeterminate && <Minus size={10} strokeWidth={3.5} color="#fff" />}
    </button>
  )
}

function FilterSelect<T extends string>({
  value,
  onChange,
  options,
  active,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  active: boolean
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="appearance-none rounded-full border py-2 pl-3.5 pr-8 text-[11.5px] font-semibold outline-none"
        style={
          active
            ? { background: 'rgba(180,76,246,.16)', borderColor: '#B44CF6', color: 'var(--text)' }
            : { background: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-2)' }
        }
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown
        size={12}
        strokeWidth={2.4}
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2"
        style={{ color: active ? 'var(--text)' : 'var(--text-3)' }}
      />
    </div>
  )
}

function DesktopTransactions({
  txns,
  accounts,
  reload,
}: {
  txns: Transaction[]
  accounts: Account[]
  reload: () => Promise<void>
}) {
  usePrices() // subscribe so amounts re-derive when live FX refreshes
  const { fx } = liveInputs()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const now = useMemo(() => new Date(), [])
  const [year, setYear] = useState(now.getFullYear())
  const [month0, setMonth0] = useState(now.getMonth())
  const [type, setType] = useState<TypeFilterValue>('All')
  // Reads `?category=` (and `?from=`/`?to=`) once on mount — lets Analysis's category deep-dive
  // ("See N txns") land here pre-filtered to the exact bucket period it was computed over,
  // without duplicating this table's filter logic (see task-4-brief.md).
  const [category, setCategory] = useState(() => {
    const fromQuery = searchParams.get('category')
    return fromQuery && CATEGORIES.some((c) => c.name === fromQuery) ? fromQuery : 'All'
  })
  const [dateRange, setDateRange] = useState<DateRangeFilter | null>(() => {
    const from = searchParams.get('from')
    const to = searchParams.get('to')
    return from && to ? { from, to } : null
  })
  const [accountId, setAccountId] = useState('All')
  const [owner, setOwner] = useState<OwnerFilterValue>('All')
  const [sharedOnly, setSharedOnly] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const monthOptions = useMemo(() => {
    const opts = distinctMonths(txns)
    const hasCurrent = opts.some((o) => o.year === now.getFullYear() && o.month0 === now.getMonth())
    return hasCurrent ? opts : [{ year: now.getFullYear(), month0: now.getMonth() }, ...opts]
  }, [txns, now])

  const filters: TransactionsTableFilters = { year, month0, type, category, accountId, owner, sharedOnly, search, dateRange }
  const filteredRows = useMemo(
    () => applyTransactionFilters(txns, filters),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [txns, year, month0, type, category, accountId, owner, sharedOnly, search, dateRange],
  )
  const sum = useMemo(() => filteredSum(filteredRows, fx), [filteredRows, fx])
  const pageResult = useMemo(() => paginate(filteredRows, page), [filteredRows, page])

  useEffect(() => {
    setPage(1)
    setSelected(new Set())
  }, [year, month0, type, category, accountId, owner, sharedOnly, search, dateRange])

  const totalRecords = countForOwner(txns, owner)
  const monthRecords = dateRange
    ? countForOwnerInDateRange(txns, owner, dateRange.from, dateRange.to)
    : countForOwnerInMonth(txns, owner, year, month0)
  const periodLabel = dateRange ? dateRangeLabel(dateRange) : monthYearLabel(year, month0)

  const visibleIds = pageResult.rows.map((t) => t.id)
  const selState = selectionState(visibleIds, selected)
  const selectedRows = useMemo(() => txns.filter((t) => selected.has(t.id)), [txns, selected])
  const selectedSum = useMemo(() => filteredSum(selectedRows, fx), [selectedRows, fx])

  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev)
      if (selState === 'all') visibleIds.forEach((id) => next.delete(id))
      else visibleIds.forEach((id) => next.add(id))
      return next
    })
  }

  function toggleRow(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function handleDelete() {
    if (selectedRows.length === 0) return
    const label = selectedRows.length === 1 ? `"${selectedRows[0].merchant}"` : `${selectedRows.length} transactions`
    if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return
    for (const t of selectedRows) await removeEntity('transaction', t.id)
    await reload()
    setSelected(new Set())
  }

  async function handleSetOwner(newOwner: 'Bas' | 'Tere') {
    for (const t of selectedRows) await putEntity('transaction', { ...t, owner: newOwner })
    await reload()
    setSelected(new Set())
  }

  async function handleCategorize(categoryName: string) {
    const cat = CATEGORIES.find((c) => c.name === categoryName)
    if (!cat) return
    for (const t of selectedRows) await putEntity('transaction', { ...t, category: cat.name, categoryColor: cat.color })
    await reload()
    setSelected(new Set())
  }

  async function handleMarkShared() {
    const nextShared = !selectedRows.every((t) => t.shared === true)
    for (const t of selectedRows) await putEntity('transaction', { ...t, shared: nextShared })
    await reload()
    setSelected(new Set())
  }

  function handleExport() {
    const csv = transactionsToCsv(filteredRows)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `transactions-${year}-${String(month0 + 1).padStart(2, '0')}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const allSelectedShared = selectedRows.length > 0 && selectedRows.every((t) => t.shared === true)
  const pages = pageWindow(pageResult.page, pageResult.pageCount)

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[24px] font-extrabold tracking-[-0.4px]">Transactions</div>
          <div className="mt-0.5 text-[12px] tnum" style={{ color: 'var(--text-3)' }}>
            {totalRecords} records · showing {monthRecords} in {periodLabel}
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <div
            className="flex items-center gap-2 rounded-full border px-4 py-2.5"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', width: 260 }}
          >
            <Search size={15} strokeWidth={1.8} style={{ color: 'var(--text-3)' }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search merchant, note, amount…"
              className="w-full bg-transparent text-[12px] outline-none"
              style={{ color: 'var(--text)' }}
            />
          </div>
          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-[11.5px] font-semibold"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
          >
            <Download size={14} strokeWidth={1.8} />
            Export
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {dateRange ? (
          <div
            className="flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[11.5px] font-semibold"
            style={{ background: 'rgba(180,76,246,.16)', borderColor: '#B44CF6', color: 'var(--text)' }}
          >
            {dateRangeLabel(dateRange)}
            <button onClick={() => setDateRange(null)} aria-label="Clear date range filter">
              <X size={12} strokeWidth={2.4} />
            </button>
          </div>
        ) : (
          <FilterSelect
            value={`${year}-${month0}`}
            onChange={(v) => {
              const [y, m] = v.split('-').map(Number)
              setYear(y)
              setMonth0(m)
            }}
            options={monthOptions.map((o) => ({ value: `${o.year}-${o.month0}`, label: monthYearLabel(o.year, o.month0) }))}
            active
          />
        )}
        <FilterSelect
          value={type}
          onChange={setType}
          options={[
            { value: 'All' as const, label: 'Type' },
            { value: 'expense' as const, label: 'Expense' },
            { value: 'income' as const, label: 'Income' },
            { value: 'transfer' as const, label: 'Transfer' },
          ]}
          active={type !== 'All'}
        />
        <FilterSelect
          value={category}
          onChange={setCategory}
          options={[{ value: 'All', label: 'Category' }, ...CATEGORIES.map((c) => ({ value: c.name, label: c.name }))]}
          active={category !== 'All'}
        />
        <FilterSelect
          value={accountId}
          onChange={setAccountId}
          options={[{ value: 'All', label: 'Account' }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
          active={accountId !== 'All'}
        />
        <FilterSelect
          value={owner}
          onChange={setOwner}
          options={[
            { value: 'All' as const, label: 'Owner' },
            { value: 'Bas' as const, label: 'Bas' },
            { value: 'Tere' as const, label: 'Tere' },
          ]}
          active={owner !== 'All'}
        />
        <button
          onClick={() => setSharedOnly((s) => !s)}
          className="rounded-full border px-3.5 py-2 text-[11.5px] font-semibold"
          style={
            sharedOnly
              ? { background: 'rgba(180,76,246,.16)', borderColor: '#B44CF6', color: 'var(--text)' }
              : { background: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-2)' }
          }
        >
          Shared only
        </button>

        {selectedRows.length > 0 ? (
          <div
            className="ml-auto flex flex-wrap items-center gap-2 rounded-2xl px-3.5 py-2 text-white shadow-[0_12px_30px_rgba(124,58,237,.3)]"
            style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
          >
            <div className="text-[12.5px] font-extrabold tnum">{selectedRows.length} selected</div>
            <div className="h-5 w-px bg-white/25" />
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) void handleCategorize(e.target.value)
              }}
              className="rounded-full border-0 bg-black/20 px-3 py-1.5 text-[11.5px] font-bold text-white outline-none"
            >
              <option value="" disabled>
                Categorize
              </option>
              {CATEGORIES.map((c) => (
                <option key={c.name} value={c.name} className="text-black">
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) void handleSetOwner(e.target.value as 'Bas' | 'Tere')
              }}
              className="rounded-full border-0 bg-black/20 px-3 py-1.5 text-[11.5px] font-bold text-white outline-none"
            >
              <option value="" disabled>
                Set owner
              </option>
              <option value="Bas" className="text-black">
                Bas
              </option>
              <option value="Tere" className="text-black">
                Tere
              </option>
            </select>
            <button
              onClick={() => void handleMarkShared()}
              className="rounded-full bg-black/20 px-3 py-1.5 text-[11.5px] font-bold"
            >
              {allSelectedShared ? 'Unmark shared' : 'Mark shared'}
            </button>
            <button
              onClick={() => void handleDelete()}
              className="flex items-center gap-1.5 rounded-full bg-black/20 px-3 py-1.5 text-[11.5px] font-bold"
              style={{ color: '#F87171' }}
            >
              <Trash2 size={13} strokeWidth={2} />
              Delete
            </button>
            <div className="ml-auto text-[11px] tnum text-white/80">
              selected total {selectedSum >= 0 ? '+' : ''}
              {formatAmount(selectedSum, 'IDR')}
            </div>
          </div>
        ) : (
          <div className="ml-auto text-[11px] tnum" style={{ color: 'var(--text-3)' }}>
            sum of filtered{' '}
            <b style={{ color: sum < 0 ? 'var(--text-neg)' : sum > 0 ? 'var(--text-pos)' : 'var(--text-2)' }}>
              {sum >= 0 ? '+' : ''}
              {formatAmount(sum, 'IDR')}
            </b>
          </div>
        )}
      </div>

      <div className="mt-3.5 overflow-hidden rounded-[24px] border" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
        <div
          className="flex items-center gap-3.5 px-[18px] py-3 text-[10.5px] font-bold tracking-wide uppercase"
          style={{ background: 'var(--surface-2)', color: 'var(--text-3)', borderBottom: '1px solid var(--border)' }}
        >
          <TableCheckbox state={selState} onClick={toggleAll} />
          <div style={{ width: 76 }}>Date</div>
          <div className="flex-[1.6]">Merchant / note</div>
          <div style={{ width: 130 }}>Category</div>
          <div style={{ width: 120 }}>Account</div>
          <div style={{ width: 64 }}>Owner</div>
          <div style={{ width: 74 }}>Source</div>
          <div style={{ width: 132 }} className="text-right">
            Amount
          </div>
        </div>

        {pageResult.rows.length === 0 && (
          <div className="p-10 text-center text-[12.5px]" style={{ color: 'var(--text-3)' }}>
            No transactions match these filters.
          </div>
        )}

        {pageResult.rows.map((t, i) => {
          const checked = selected.has(t.id)
          const chip = ownerChipLabel(t)
          const amountColor = t.type === 'transfer' ? 'var(--text-2)' : t.amount > 0 ? 'var(--text-pos)' : 'var(--text-neg)'
          return (
            <div
              key={t.id}
              onClick={() => navigate('/transactions/' + t.id + '/edit')}
              className="flex cursor-pointer items-center gap-3.5 px-[18px] py-3 text-[12px]"
              style={{
                borderBottom: i < pageResult.rows.length - 1 ? '1px solid var(--border)' : undefined,
                background: checked ? 'rgba(180,76,246,.09)' : undefined,
              }}
            >
              <TableCheckbox
                state={checked}
                onClick={(e) => {
                  e.stopPropagation()
                  toggleRow(t.id)
                }}
              />
              <div className="tnum" style={{ width: 76, color: 'var(--text-2)' }}>
                {shortDate(t.date)}
              </div>
              <div className="flex min-w-0 flex-[1.6] items-center gap-1.5">
                <span className="truncate font-semibold">{t.merchant}</span>
                {t.note && (
                  <span className="shrink-0" style={{ color: 'var(--text-3)' }}>
                    · {t.note}
                  </span>
                )}
                {t.shared && <SharedBadge />}
              </div>
              <div style={{ width: 130 }} className="flex min-w-0 items-center gap-2">
                <CategoryIcon icon={iconForCategory(t.category)} color={t.categoryColor} size={22} />
                <span className="truncate text-[11.5px]" style={{ color: 'var(--text-2)' }}>
                  {t.category}
                </span>
              </div>
              <div style={{ width: 120, color: 'var(--text-2)' }} className="truncate text-[11.5px]">
                {t.account}
              </div>
              <div style={{ width: 64 }}>
                <div
                  className="flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-extrabold"
                  style={
                    chip === 'B+T'
                      ? { background: 'var(--track)', color: 'var(--text-2)' }
                      : chip === 'B'
                        ? { background: 'linear-gradient(140deg,#B44CF6,#7C3AED)', color: '#fff' }
                        : { background: 'linear-gradient(140deg,#F472B6,#DB2777)', color: '#fff' }
                  }
                >
                  {chip}
                </div>
              </div>
              <div
                style={{ width: 74, color: t.source === 'manual' ? 'var(--text-3)' : 'var(--accent-link)' }}
                className="text-[10.5px] font-semibold"
              >
                {t.source}
              </div>
              <div style={{ width: 132 }} className="text-right">
                <div className="tnum font-bold" style={{ color: amountColor }}>
                  {t.amount > 0 ? '+' : ''}
                  {formatAmount(t.amount, t.currency)}
                </div>
                {t.currency !== 'IDR' && (
                  <div className="tnum text-[9.5px]" style={{ color: 'var(--text-3)' }}>
                    ≈ {formatAmount(toIdr(t.amount, t.currency, fx), 'IDR')}
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <div className="mt-3.5 flex items-center justify-between">
        <div className="text-[11px] tnum" style={{ color: 'var(--text-3)' }}>
          Rows {pageResult.startIndex}–{pageResult.endIndex} of {pageResult.total}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={pageResult.page === 1}
            className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] border disabled:opacity-40"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
          >
            <ChevronLeft size={14} strokeWidth={2} />
          </button>
          {pages.map((n) => (
            <button
              key={n}
              onClick={() => setPage(n)}
              className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] border text-[12px] font-bold"
              style={
                n === pageResult.page
                  ? { background: 'var(--nav-pill)', color: 'var(--nav-pill-ink)', borderColor: 'transparent' }
                  : { background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)', fontWeight: 500 }
              }
            >
              {n}
            </button>
          ))}
          <button
            onClick={() => setPage((p) => Math.min(pageResult.pageCount, p + 1))}
            disabled={pageResult.page === pageResult.pageCount}
            className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] border disabled:opacity-40"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
          >
            <ChevronRight size={14} strokeWidth={2} />
          </button>
        </div>
      </div>
    </div>
  )
}
