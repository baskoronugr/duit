import { describe, it, expect } from 'vitest'
import type { Transaction } from './mockData'
import type { FxToIdr } from './prices'
import {
  PAGE_SIZE,
  matchesSearch,
  matchesType,
  matchesCategory,
  matchesAccount,
  matchesOwnerFilter,
  matchesShared,
  matchesMonth,
  matchesDateRange,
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
  type TransactionsTableFilters,
} from './transactionsTable'

const fx: FxToIdr = { IDR: 1, USD: 16_000, JPY: 100, SGD: 12_000, CNY: 2_200 }

function txn(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 't1',
    merchant: 'Superindo',
    category: 'Groceries',
    categoryColor: '#2DD4BF',
    account: 'BCA Utama',
    accountId: 'bca-utama',
    amount: -187_500,
    currency: 'IDR',
    date: '2026-07-18',
    owner: 'Bas',
    source: 'manual',
    type: 'expense',
    ...overrides,
  }
}

function baseFilters(overrides: Partial<TransactionsTableFilters> = {}): TransactionsTableFilters {
  return {
    year: 2026,
    month0: 6, // July (0-indexed)
    type: 'All',
    category: 'All',
    accountId: 'All',
    owner: 'All',
    sharedOnly: false,
    search: '',
    ...overrides,
  }
}

describe('matchesSearch', () => {
  it('matches on merchant (case-insensitive)', () => {
    expect(matchesSearch(txn({ merchant: 'Kopi Kenangan' }), 'kopi')).toBe(true)
    expect(matchesSearch(txn({ merchant: 'Kopi Kenangan' }), 'starbucks')).toBe(false)
  })

  it('matches on note when present', () => {
    expect(matchesSearch(txn({ note: 'sore snack' }), 'snack')).toBe(true)
  })

  it('does not throw when note is absent', () => {
    expect(matchesSearch(txn({ note: undefined }), 'snack')).toBe(false)
  })

  it('matches on category', () => {
    expect(matchesSearch(txn({ category: 'Groceries' }), 'grocer')).toBe(true)
  })

  it('matches on account', () => {
    expect(matchesSearch(txn({ account: 'BCA Visa' }), 'visa')).toBe(true)
  })

  it('matches digits typed against the absolute amount as a substring of its unformatted digits', () => {
    expect(matchesSearch(txn({ amount: -187_500 }), '1875')).toBe(true)
    expect(matchesSearch(txn({ amount: -187_500 }), '875')).toBe(true)
    expect(matchesSearch(txn({ amount: -187_500 }), '9999')).toBe(false)
  })

  it('matches a positive amount by its digits regardless of sign', () => {
    expect(matchesSearch(txn({ amount: 28_500_000, type: 'income' }), '28500000')).toBe(true)
  })

  it('matches cents on a 2-decimal currency, not just the whole-unit digits', () => {
    expect(matchesSearch(txn({ amount: -12.4, currency: 'USD' }), '40')).toBe(true)
    expect(matchesSearch(txn({ amount: -12.4, currency: 'USD' }), '1240')).toBe(true)
    expect(matchesSearch(txn({ amount: -12.4, currency: 'USD' }), '99')).toBe(false)
  })

  it('empty query matches everything', () => {
    expect(matchesSearch(txn(), '')).toBe(true)
    expect(matchesSearch(txn(), '   ')).toBe(true)
  })
})

describe('matchesType', () => {
  it('All matches every type', () => {
    expect(matchesType(txn({ type: 'income' }), 'All')).toBe(true)
  })
  it('matches only the exact type otherwise', () => {
    expect(matchesType(txn({ type: 'expense' }), 'expense')).toBe(true)
    expect(matchesType(txn({ type: 'expense' }), 'income')).toBe(false)
  })
})

describe('matchesCategory', () => {
  it('All matches every category', () => {
    expect(matchesCategory(txn({ category: 'Dining' }), 'All')).toBe(true)
  })
  it('resolves legacy category aliases to canonical names', () => {
    expect(matchesCategory(txn({ category: 'Subscription' }), 'Subscriptions')).toBe(true)
  })
  it('does not match a different category', () => {
    expect(matchesCategory(txn({ category: 'Dining' }), 'Groceries')).toBe(false)
  })
})

describe('matchesAccount', () => {
  it('All matches every account', () => {
    expect(matchesAccount(txn({ accountId: 'gopay' }), 'All')).toBe(true)
  })
  it('matches by accountId', () => {
    expect(matchesAccount(txn({ accountId: 'gopay' }), 'gopay')).toBe(true)
    expect(matchesAccount(txn({ accountId: 'gopay' }), 'bca-utama')).toBe(false)
  })
})

describe('matchesOwnerFilter', () => {
  it('All matches everyone', () => {
    expect(matchesOwnerFilter(txn({ owner: 'Tere' }), 'All')).toBe(true)
  })
  it('matches the exact owner', () => {
    expect(matchesOwnerFilter(txn({ owner: 'Bas' }), 'Bas')).toBe(true)
    expect(matchesOwnerFilter(txn({ owner: 'Tere' }), 'Bas')).toBe(false)
  })
  it('a shared transaction matches both owners', () => {
    expect(matchesOwnerFilter(txn({ owner: 'Bas', shared: true }), 'Tere')).toBe(true)
  })
})

describe('matchesShared', () => {
  it('passes everything when sharedOnly is false', () => {
    expect(matchesShared(txn({ shared: false }), false)).toBe(true)
  })
  it('only passes shared transactions when sharedOnly is true', () => {
    expect(matchesShared(txn({ shared: true }), true)).toBe(true)
    expect(matchesShared(txn({ shared: false }), true)).toBe(false)
    expect(matchesShared(txn({}), true)).toBe(false)
  })
})

describe('matchesMonth', () => {
  it('matches transactions within the given year/month', () => {
    expect(matchesMonth(txn({ date: '2026-07-18' }), 2026, 6)).toBe(true)
    expect(matchesMonth(txn({ date: '2026-06-18' }), 2026, 6)).toBe(false)
  })
})

describe('matchesDateRange', () => {
  it('is inclusive of both the from and to boundary dates', () => {
    expect(matchesDateRange(txn({ date: '2026-06-20' }), '2026-06-20', '2026-06-26')).toBe(true)
    expect(matchesDateRange(txn({ date: '2026-06-26' }), '2026-06-20', '2026-06-26')).toBe(true)
  })

  it('excludes dates outside the range on either side', () => {
    expect(matchesDateRange(txn({ date: '2026-06-19' }), '2026-06-20', '2026-06-26')).toBe(false)
    expect(matchesDateRange(txn({ date: '2026-06-27' }), '2026-06-20', '2026-06-26')).toBe(false)
  })
})

describe('applyTransactionFilters', () => {
  const txns: Transaction[] = [
    txn({ id: 't1', merchant: 'Superindo', date: '2026-07-18', category: 'Groceries', accountId: 'bca-utama', owner: 'Bas', amount: -187_500 }),
    txn({ id: 't2', merchant: 'Kopi Kenangan', date: '2026-07-17', category: 'Dining', accountId: 'gopay', owner: 'Tere', amount: -38_000, type: 'expense' }),
    txn({ id: 't3', merchant: 'Salary', date: '2026-07-16', category: 'Income', accountId: 'bca-utama', owner: 'Bas', amount: 28_500_000, type: 'income' }),
    txn({ id: 't4', merchant: 'Indomaret', date: '2026-06-30', category: 'Groceries', accountId: 'bca-utama', owner: 'Bas', amount: -50_000 }),
    txn({ id: 't5', merchant: 'Grab', date: '2026-07-15', category: 'Dining', accountId: 'gopay', owner: 'Bas', amount: -20_000, shared: true }),
  ]

  it('composes month + type + category + account + owner + shared + search all at once', () => {
    const result = applyTransactionFilters(
      txns,
      baseFilters({ type: 'expense', category: 'Dining', accountId: 'gopay', owner: 'Tere' }),
    )
    // t2 owned by Tere, and t5 also qualifies: it's shared, and matchesOwner treats a shared
    // transaction as matching every owner filter (see derive.matchesOwner).
    expect(result.map((t) => t.id)).toEqual(['t2', 't5'])
  })

  it('excludes transactions outside the selected month', () => {
    const result = applyTransactionFilters(txns, baseFilters())
    expect(result.some((t) => t.id === 't4')).toBe(false)
  })

  it('sharedOnly narrows to shared transactions', () => {
    const result = applyTransactionFilters(txns, baseFilters({ sharedOnly: true }))
    expect(result.map((t) => t.id)).toEqual(['t5'])
  })

  it('search narrows the month-filtered set further', () => {
    const result = applyTransactionFilters(txns, baseFilters({ search: 'superindo' }))
    expect(result.map((t) => t.id)).toEqual(['t1'])
  })

  it('returns results sorted by date descending', () => {
    const result = applyTransactionFilters(txns, baseFilters())
    const dates = result.map((t) => t.date)
    expect(dates).toEqual([...dates].sort().reverse())
  })

  it('returns an empty array when nothing matches', () => {
    const result = applyTransactionFilters(txns, baseFilters({ category: 'Health' }))
    expect(result).toEqual([])
  })

  it('an explicit dateRange supersedes year/month0, inclusive at both ends', () => {
    // t4 (2026-06-30) falls outside the base filters' July month, but is inside this range;
    // t3 (2026-07-16) and t5 (2026-07-15) sit exactly on/near the range's boundary.
    const result = applyTransactionFilters(txns, baseFilters({ dateRange: { from: '2026-06-30', to: '2026-07-16' } }))
    expect(result.map((t) => t.id).sort()).toEqual(['t3', 't4', 't5'])
  })

  it('composes the dateRange filter with category', () => {
    const result = applyTransactionFilters(
      txns,
      baseFilters({ dateRange: { from: '2026-07-15', to: '2026-07-18' }, category: 'Dining' }),
    )
    // Both Dining rows fall in range (t1/Groceries and t4/out-of-range are excluded either way).
    expect(result.map((t) => t.id)).toEqual(['t2', 't5'])
  })

  it('returns an empty array when the dateRange contains no transactions', () => {
    const result = applyTransactionFilters(txns, baseFilters({ dateRange: { from: '2026-01-01', to: '2026-01-31' } }))
    expect(result).toEqual([])
  })
})

describe('filteredSum', () => {
  it('sums same-currency amounts as-is', () => {
    const txns = [txn({ amount: -100_000, currency: 'IDR' }), txn({ amount: 50_000, currency: 'IDR' })]
    expect(filteredSum(txns, fx)).toBe(-50_000)
  })

  it('converts foreign-currency amounts to IDR before summing', () => {
    const txns = [txn({ amount: -10, currency: 'USD' }), txn({ amount: 100_000, currency: 'IDR' })]
    expect(filteredSum(txns, fx)).toBe(100_000 - 10 * 16_000)
  })

  it('returns 0 for an empty list', () => {
    expect(filteredSum([], fx)).toBe(0)
  })
})

describe('paginate', () => {
  const rows = Array.from({ length: 60 }, (_, i) => i)

  it('returns page size PAGE_SIZE (25) rows by default', () => {
    const result = paginate(rows, 1)
    expect(result.rows).toHaveLength(PAGE_SIZE)
    expect(result.rows[0]).toBe(0)
    expect(result.rows[24]).toBe(24)
  })

  it('computes the correct page count', () => {
    expect(paginate(rows, 1).pageCount).toBe(3)
  })

  it('returns the correct final partial page', () => {
    const result = paginate(rows, 3)
    expect(result.rows).toHaveLength(10)
    expect(result.startIndex).toBe(51)
    expect(result.endIndex).toBe(60)
  })

  it('clamps a page number above pageCount down to the last page', () => {
    const result = paginate(rows, 99)
    expect(result.page).toBe(3)
  })

  it('clamps a page number below 1 up to page 1', () => {
    const result = paginate(rows, 0)
    expect(result.page).toBe(1)
  })

  it('handles an empty row set without dividing by zero', () => {
    const result = paginate([], 1)
    expect(result.rows).toEqual([])
    expect(result.pageCount).toBe(1)
    expect(result.startIndex).toBe(0)
    expect(result.endIndex).toBe(0)
  })

  it('reports startIndex/endIndex 1-based for a full first page', () => {
    const result = paginate(rows, 1)
    expect(result.startIndex).toBe(1)
    expect(result.endIndex).toBe(25)
  })
})

describe('distinctMonths', () => {
  it('returns distinct year/month pairs sorted most-recent first', () => {
    const txns = [
      txn({ date: '2026-06-01' }),
      txn({ date: '2026-07-18' }),
      txn({ date: '2026-07-01' }),
      txn({ date: '2025-12-25' }),
    ]
    expect(distinctMonths(txns)).toEqual([
      { year: 2026, month0: 6 },
      { year: 2026, month0: 5 },
      { year: 2025, month0: 11 },
    ])
  })

  it('returns an empty array for no transactions', () => {
    expect(distinctMonths([])).toEqual([])
  })
})

describe('monthYearLabel', () => {
  it('formats a year/month0 pair as "Month YYYY"', () => {
    expect(monthYearLabel(2026, 6)).toBe('July 2026')
    expect(monthYearLabel(2026, 0)).toBe('January 2026')
    expect(monthYearLabel(2026, 11)).toBe('December 2026')
  })

  it('reflects a month past the end of any hardcoded month list — the label is always derived, never stale (C3)', () => {
    // Regression for the frozen ['Apr 2026', ..., 'Aug 2026'] literal: any year/month0 the ledger
    // actually contains must produce a real, matching label — September and beyond included.
    expect(monthYearLabel(2026, 8)).toBe('September 2026')
    expect(monthYearLabel(2027, 0)).toBe('January 2027')
  })
})

describe('countForOwner / countForOwnerInMonth', () => {
  const txns = [
    txn({ id: 't1', owner: 'Bas', date: '2026-07-18' }),
    txn({ id: 't2', owner: 'Tere', date: '2026-07-17' }),
    txn({ id: 't3', owner: 'Bas', date: '2026-06-01' }),
    txn({ id: 't4', owner: 'Tere', shared: true, date: '2026-07-01' }),
  ]

  it('counts all transactions matching the owner filter regardless of month', () => {
    expect(countForOwner(txns, 'All')).toBe(4)
    expect(countForOwner(txns, 'Bas')).toBe(3) // t1, t3, and t4 (shared matches every owner)
    expect(countForOwner(txns, 'Tere')).toBe(2) // t2, and t4 (shared)
  })

  it('counts only transactions matching the owner filter within the given month', () => {
    expect(countForOwnerInMonth(txns, 'All', 2026, 6)).toBe(3) // t1, t2, t4
    expect(countForOwnerInMonth(txns, 'Bas', 2026, 6)).toBe(2) // t1, t4 (shared)
  })

  it('counts only transactions matching the owner filter within the given inclusive date range', () => {
    expect(countForOwnerInDateRange(txns, 'All', '2026-06-01', '2026-07-01')).toBe(2) // t3, t4
    expect(countForOwnerInDateRange(txns, 'Bas', '2026-06-01', '2026-07-01')).toBe(2) // t3, t4 (shared)
    expect(countForOwnerInDateRange(txns, 'Tere', '2026-06-01', '2026-07-01')).toBe(1) // t4 (shared)
  })
})

describe('ownerChipLabel', () => {
  it('returns B+T for a shared transaction regardless of owner', () => {
    expect(ownerChipLabel({ owner: 'Bas', shared: true })).toBe('B+T')
    expect(ownerChipLabel({ owner: 'Tere', shared: true })).toBe('B+T')
  })
  it('returns B for Bas when not shared', () => {
    expect(ownerChipLabel({ owner: 'Bas', shared: false })).toBe('B')
  })
  it('returns T for Tere when not shared', () => {
    expect(ownerChipLabel({ owner: 'Tere' })).toBe('T')
  })
})

describe('selectionState', () => {
  it('is none when nothing is selected', () => {
    expect(selectionState(['a', 'b'], new Set())).toBe('none')
  })
  it('is all when every visible id is selected', () => {
    expect(selectionState(['a', 'b'], new Set(['a', 'b']))).toBe('all')
  })
  it('is some when only part of the visible ids are selected', () => {
    expect(selectionState(['a', 'b'], new Set(['a']))).toBe('some')
  })
  it('is none when there are no visible rows', () => {
    expect(selectionState([], new Set(['a']))).toBe('none')
  })
})

describe('transactionsToCsv', () => {
  it('emits a header row with the exact required columns', () => {
    const csv = transactionsToCsv([])
    expect(csv).toBe('Date,Merchant,Note,Category,Account,Owner,Shared,Source,Currency,Amount')
  })

  it('emits one row per transaction with raw (unformatted) values', () => {
    const csv = transactionsToCsv([
      txn({ date: '2026-07-18', merchant: 'Superindo', note: undefined, category: 'Groceries', account: 'BCA Utama', owner: 'Bas', shared: false, source: 'manual', currency: 'IDR', amount: -187_500 }),
    ])
    const lines = csv.split('\r\n')
    expect(lines[1]).toBe('2026-07-18,Superindo,,Groceries,BCA Utama,Bas,No,manual,IDR,-187500')
  })

  it('marks shared transactions as Yes', () => {
    const csv = transactionsToCsv([txn({ shared: true })])
    expect(csv.split('\r\n')[1]).toContain(',Yes,')
  })

  it('includes the note column when present', () => {
    const csv = transactionsToCsv([txn({ note: 'sore snack' })])
    expect(csv.split('\r\n')[1]).toContain('sore snack')
  })

  it('quotes fields containing commas', () => {
    const csv = transactionsToCsv([txn({ merchant: 'Kopi, Kenangan' })])
    expect(csv.split('\r\n')[1]).toContain('"Kopi, Kenangan"')
  })
})
