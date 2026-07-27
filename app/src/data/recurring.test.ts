import { describe, it, expect } from 'vitest'
import { monthEvents, monthRollup, sortSubscriptionsByCadence, parseDueDay, type RecurringInputs } from './recurring'
import type { Subscription, IncomeEntry, Account } from './mockData'

const fx = { IDR: 1, USD: 16_000, JPY: 100, SGD: 12_000, CNY: 2_200 }

function sub(overrides: Partial<Subscription>): Subscription {
  return {
    id: 'sub',
    name: 'Sub',
    initial: 'S',
    color: '#000000',
    amount: 100_000,
    currency: 'IDR',
    renewsInDays: 0,
    owner: 'Bas',
    cadence: 'monthly',
    ...overrides,
  }
}

function income(overrides: Partial<IncomeEntry>): IncomeEntry {
  return {
    id: 'inc',
    source: 'Salary',
    kind: 'Salary',
    account: 'BCA Utama',
    amount: 1_000_000,
    currency: 'IDR',
    date: '2026-07-17',
    owner: 'Bas',
    recurring: true,
    ...overrides,
  }
}

function account(overrides: Partial<Account>): Account {
  return {
    id: 'acc',
    name: 'Card',
    institution: 'Bank',
    masked: '',
    type: 'credit_card',
    currency: 'IDR',
    balance: 0,
    openingBalance: -1_000_000,
    owner: 'Bas',
    color: '#000000',
    ...overrides,
  }
}

function emptyInputs(overrides: Partial<RecurringInputs> = {}): RecurringInputs {
  return { subscriptions: [], income: [], accounts: [], transactions: [], ...overrides }
}

describe('monthEvents — subscriptions', () => {
  it('places a monthly subscription on its next renewal day-of-month, every month it is viewed', () => {
    const now = new Date(2026, 6, 26) // 26 Jul 2026
    const subs = [sub({ id: 'netflix', name: 'Netflix', renewsInDays: 3 })] // -> 29 Jul 2026
    const julyEvents = monthEvents(2026, 6, emptyInputs({ subscriptions: subs }), now)
    expect(julyEvents).toEqual([
      expect.objectContaining({ date: '2026-07-29', kind: 'subscription', label: 'Netflix' }),
    ])

    // Same subscription, viewed in August: still recurs, same day-of-month.
    const augEvents = monthEvents(2026, 7, emptyInputs({ subscriptions: subs }), now)
    expect(augEvents).toEqual([expect.objectContaining({ date: '2026-08-29', kind: 'subscription' })])
  })

  it('clamps a day-31 monthly subscription to the last day of a shorter month (month-boundary)', () => {
    const now = new Date(2026, 0, 30) // 30 Jan 2026
    const subs = [sub({ id: 'rent', renewsInDays: 1 })] // -> 31 Jan 2026, day-of-month 31
    const febEvents = monthEvents(2026, 1, emptyInputs({ subscriptions: subs }), now) // Feb 2026 has 28 days
    expect(febEvents).toEqual([expect.objectContaining({ date: '2026-02-28' })])
  })

  it('only places an annual subscription in its actual renewal month, not other months', () => {
    const now = new Date(2026, 6, 26) // 26 Jul 2026
    const subs = [sub({ id: 'domain', renewsInDays: 10, cadence: 'annual' })] // -> 5 Aug 2026
    expect(monthEvents(2026, 7, emptyInputs({ subscriptions: subs }), now)).toEqual([
      expect.objectContaining({ date: '2026-08-05', kind: 'subscription' }),
    ])
    expect(monthEvents(2026, 6, emptyInputs({ subscriptions: subs }), now)).toEqual([])
    expect(monthEvents(2026, 8, emptyInputs({ subscriptions: subs }), now)).toEqual([])
  })

  it('recurs an annual subscription in its renewal month every year at or after the first renewal', () => {
    const now = new Date(2026, 6, 26) // 26 Jul 2026
    const subs = [sub({ id: 'domain', renewsInDays: 10, cadence: 'annual' })] // -> 5 Aug 2026
    // Still recurs two years later, in the same renewal month.
    expect(monthEvents(2028, 7, emptyInputs({ subscriptions: subs }), now)).toEqual([
      expect.objectContaining({ date: '2028-08-05', kind: 'subscription' }),
    ])
    // And does not appear before its first renewal year.
    expect(monthEvents(2025, 7, emptyInputs({ subscriptions: subs }), now)).toEqual([])
  })

  it('clamps an annual subscription renewal day for short months in later years', () => {
    const now = new Date(2024, 1, 20) // 20 Feb 2024 (leap year)
    const subs = [sub({ id: 'leap', renewsInDays: 9, cadence: 'annual' })] // -> 29 Feb 2024
    // 2025 is not a leap year — Feb has 28 days, so the renewal clamps to the 28th.
    expect(monthEvents(2025, 1, emptyInputs({ subscriptions: subs }), now)).toEqual([
      expect.objectContaining({ date: '2025-02-28', kind: 'subscription' }),
    ])
  })

  // I4 — a quarterly subscription must recur every 3 months from its renewal month, not every
  // month (which would silently triple-count it as if it were monthly).
  it('places a quarterly subscription only in its renewal month and every 3 months after (I4)', () => {
    const now = new Date(2026, 6, 26) // 26 Jul 2026
    const subs = [sub({ id: 'gym', renewsInDays: 10, cadence: 'quarterly', amount: 900_000 })] // -> 5 Aug 2026
    // Renewal month itself.
    expect(monthEvents(2026, 7, emptyInputs({ subscriptions: subs }), now)).toEqual([
      expect.objectContaining({ date: '2026-08-05', kind: 'subscription', amount: 900_000 }),
    ])
    // Not the months in between.
    expect(monthEvents(2026, 8, emptyInputs({ subscriptions: subs }), now)).toEqual([])
    expect(monthEvents(2026, 9, emptyInputs({ subscriptions: subs }), now)).toEqual([])
    // 3 months later, it recurs again.
    expect(monthEvents(2026, 10, emptyInputs({ subscriptions: subs }), now)).toEqual([
      expect.objectContaining({ date: '2026-11-05', kind: 'subscription' }),
    ])
    // And does not appear before its first renewal month.
    expect(monthEvents(2026, 6, emptyInputs({ subscriptions: subs }), now)).toEqual([])
  })

  it('clamps a quarterly subscription renewal day for a shorter month down the line', () => {
    const now = new Date(2026, 4, 30) // 30 May 2026
    const subs = [sub({ id: 'q31', renewsInDays: 1, cadence: 'quarterly' })] // -> 31 May 2026, day-of-month 31
    // 3 months later is August (31 days) — still lands on the 31st.
    expect(monthEvents(2026, 7, emptyInputs({ subscriptions: subs }), now)).toEqual([
      expect.objectContaining({ date: '2026-08-31' }),
    ])
    // 6 months later is November (30 days) — clamps to the 30th.
    expect(monthEvents(2026, 10, emptyInputs({ subscriptions: subs }), now)).toEqual([
      expect.objectContaining({ date: '2026-11-30' }),
    ])
  })
})

describe('monthEvents — income', () => {
  it('places recurring income on its pay day, and ignores non-recurring entries', () => {
    const inputs = emptyInputs({
      income: [
        income({ id: 'salary', source: 'Salary', date: '2026-07-17', recurring: true }),
        income({ id: 'freelance', source: 'Freelance', date: '2026-07-10', recurring: false }),
      ],
    })
    const events = monthEvents(2026, 6, inputs)
    expect(events).toEqual([expect.objectContaining({ date: '2026-07-17', kind: 'income', label: 'Salary' })])
  })

  it('clamps a recurring pay day past month-end (month-boundary)', () => {
    const inputs = emptyInputs({ income: [income({ date: '2026-01-31', recurring: true })] })
    const events = monthEvents(2026, 1, inputs) // Feb 2026, 28 days
    expect(events).toEqual([expect.objectContaining({ date: '2026-02-28' })])
  })
})

describe('monthEvents — card due dates', () => {
  it('derives a bill event from the account due-date field, every month', () => {
    const inputs = emptyInputs({
      accounts: [account({ id: 'visa', name: 'BCA Visa', dueDate: '5 Aug', openingBalance: -4_820_000 })],
    })
    const events = monthEvents(2026, 6, inputs) // July — dueDate's month text is ignored, only the day recurs
    expect(events).toEqual([
      expect.objectContaining({ date: '2026-07-05', kind: 'bill', label: 'BCA Visa due', amount: 4_820_000, currency: 'IDR' }),
    ])
  })

  it('ignores non-credit-card accounts and unparsable due dates', () => {
    const inputs = emptyInputs({
      accounts: [
        account({ id: 'bank', type: 'bank', dueDate: '5 Aug' }),
        account({ id: 'visa', dueDate: undefined }),
      ],
    })
    expect(monthEvents(2026, 6, inputs)).toEqual([])
  })

  // I11 — the due amount must reflect the balance as of the month being VIEWED, not today's
  // balance regardless of which month the calendar cursor is on.
  it('reflects the balance as of the due date in the viewed month, ignoring transactions after it', () => {
    const txns = [
      {
        id: 'jul-purchase',
        merchant: 'Groceries',
        category: 'Groceries',
        categoryColor: '#2DD4BF',
        account: 'BCA Visa',
        accountId: 'visa',
        amount: -1_000_000,
        currency: 'IDR' as const,
        date: '2026-07-10',
        owner: 'Bas' as const,
        source: 'manual' as const,
        type: 'expense' as const,
      },
      {
        id: 'aug-purchase',
        merchant: 'Electronics',
        category: 'Household',
        categoryColor: '#F59E0B',
        account: 'BCA Visa',
        accountId: 'visa',
        amount: -3_000_000,
        currency: 'IDR' as const,
        date: '2026-08-05',
        owner: 'Bas' as const,
        source: 'manual' as const,
        type: 'expense' as const,
      },
    ]
    const inputs = emptyInputs({
      accounts: [account({ id: 'visa', name: 'BCA Visa', dueDate: '10 Jul', openingBalance: 0 })],
      transactions: txns,
    })
    // Viewing July: only the July purchase has happened by the July 10 due date.
    const julyEvents = monthEvents(2026, 6, inputs)
    expect(julyEvents).toEqual([expect.objectContaining({ date: '2026-07-10', amount: 1_000_000 })])

    // Viewing August: both purchases have happened by the August 10 due date.
    const augEvents = monthEvents(2026, 7, inputs)
    expect(augEvents).toEqual([expect.objectContaining({ date: '2026-08-10', amount: 4_000_000 })])
  })

  it('does not treat a card in credit as a bill due (no Math.abs sign inversion)', () => {
    const inputs = emptyInputs({
      // Overpaid — the household paid more than they owed, so the balance is positive (in credit).
      accounts: [account({ id: 'visa', name: 'BCA Visa', dueDate: '5 Aug', openingBalance: 200_000 })],
    })
    expect(monthEvents(2026, 6, inputs)).toEqual([])
  })
})

describe('parseDueDay', () => {
  it('reads the leading day number from a "D Mon" string', () => {
    expect(parseDueDay('5 Aug')).toBe(5)
    expect(parseDueDay('28 Feb')).toBe(28)
  })

  it('returns null for missing or unparsable input', () => {
    expect(parseDueDay(undefined)).toBeNull()
    expect(parseDueDay('')).toBeNull()
    expect(parseDueDay('TBD')).toBeNull()
  })
})

describe('monthRollup', () => {
  it('sums each kind into its own line and computes freeAfterCommitments', () => {
    const events = [
      { date: '2026-07-17', kind: 'income' as const, label: 'Salary', amount: 28_500_000, currency: 'IDR' as const },
      { date: '2026-07-29', kind: 'subscription' as const, label: 'Netflix', amount: 186_000, currency: 'IDR' as const },
      { date: '2026-07-05', kind: 'bill' as const, label: 'BCA Visa due', amount: 4_820_000, currency: 'IDR' as const },
    ]
    const rollup = monthRollup(events, fx)
    expect(rollup.recurringIncome).toBe(28_500_000)
    expect(rollup.subscriptionsTotal).toBe(186_000)
    expect(rollup.subscriptionsCount).toBe(1)
    expect(rollup.cardDue).toBe(4_820_000)
    expect(rollup.cardDueDate).toBe('2026-07-05')
    expect(rollup.fixedBills).toBe(0)
    expect(rollup.freeAfterCommitments).toBe(28_500_000 - 186_000 - 4_820_000)
  })

  it('converts foreign-currency events to IDR before summing', () => {
    const events = [
      { date: '2026-07-09', kind: 'subscription' as const, label: 'iCloud+', amount: 2.99, currency: 'USD' as const },
    ]
    const rollup = monthRollup(events, fx)
    expect(rollup.subscriptionsTotal).toBeCloseTo(2.99 * 16_000)
  })

  it('is empty (all zero, no card due date) for an empty event list', () => {
    const rollup = monthRollup([], fx)
    expect(rollup).toEqual({
      recurringIncome: 0,
      fixedBills: 0,
      subscriptionsTotal: 0,
      subscriptionsCount: 0,
      cardDue: 0,
      cardDueDate: null,
      freeAfterCommitments: 0,
    })
  })

  it('picks the earliest date when multiple card-due events fall in the same month', () => {
    const events = [
      { date: '2026-07-20', kind: 'bill' as const, label: 'Card B due', amount: 1_000_000, currency: 'IDR' as const },
      { date: '2026-07-05', kind: 'bill' as const, label: 'Card A due', amount: 2_000_000, currency: 'IDR' as const },
    ]
    const rollup = monthRollup(events, fx)
    expect(rollup.cardDueDate).toBe('2026-07-05')
    expect(rollup.cardDue).toBe(3_000_000)
  })
})

describe('sortSubscriptionsByCadence', () => {
  it('sorts monthly before annual, then by IDR-equivalent amount descending within each group', () => {
    const subs = [
      sub({ id: 'small-monthly', amount: 50_000, cadence: 'monthly' }),
      sub({ id: 'annual', amount: 1_200_000, cadence: 'annual' }),
      sub({ id: 'big-monthly', amount: 200_000, cadence: 'monthly' }),
    ]
    const sorted = sortSubscriptionsByCadence(subs, fx)
    expect(sorted.map((s) => s.id)).toEqual(['big-monthly', 'small-monthly', 'annual'])
  })

  it('sorts quarterly between monthly and annual (I4)', () => {
    const subs = [
      sub({ id: 'annual', amount: 1_200_000, cadence: 'annual' }),
      sub({ id: 'monthly', amount: 200_000, cadence: 'monthly' }),
      sub({ id: 'quarterly', amount: 900_000, cadence: 'quarterly' }),
    ]
    const sorted = sortSubscriptionsByCadence(subs, fx)
    expect(sorted.map((s) => s.id)).toEqual(['monthly', 'quarterly', 'annual'])
  })
})
