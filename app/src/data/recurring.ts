import type { Subscription, IncomeEntry, Account, Transaction } from './mockData'
import type { CurrencyCode } from './currency'
import { toIdr } from './derive'
import { accountBalance } from './aggregates'
import { getFxToIdr, type FxToIdr } from './prices'

/**
 * D4 — Recurring & bills calendar (see .superpowers/sdd/task-2-brief.md).
 *
 * Builds a month's worth of recurring events from real DB collections: subscriptions
 * (respecting cadence + renewsInDays), recurring income entries (placed on their pay
 * day), and credit-card due dates (from Account.dueDate). Never reads live "now" itself
 * — callers pass `now` so the module stays pure and testable.
 */

export type RecurringEventKind = 'income' | 'subscription' | 'bill'

export interface RecurringEvent {
  /** ISO YYYY-MM-DD, always inside the requested (year, month0). */
  date: string
  kind: RecurringEventKind
  label: string
  /** Always a positive magnitude in the event's own currency. */
  amount: number
  currency: CurrencyCode
  owner?: 'Bas' | 'Tere'
  shared?: boolean
}

export interface MonthRollup {
  /** IDR total of this month's recurring income events. */
  recurringIncome: number
  /**
   * IDR total of non-subscription fixed bills (rent, utilities, etc.) due this month.
   * The app has no data source for this yet — no docType for standalone recurring
   * bills — so this always evaluates to 0 today. Kept as an explicit field so the
   * roll-up shape matches the brief/mockup and is ready to sum real data the moment
   * such a source exists, instead of being faked from the mockup's numbers.
   */
  fixedBills: number
  /** IDR total of this month's subscription events (monthly + any annual renewing this month). */
  subscriptionsTotal: number
  subscriptionsCount: number
  /** IDR total of this month's credit-card due events. */
  cardDue: number
  /** ISO date of the earliest card-due event this month, or null if none. */
  cardDueDate: string | null
  freeAfterCommitments: number
}

export interface RecurringInputs {
  subscriptions: Subscription[]
  income: IncomeEntry[]
  accounts: Account[]
  transactions: Transaction[]
}

function daysInMonth(year: number, month0: number): number {
  return new Date(year, month0 + 1, 0).getDate()
}

function clampDay(year: number, month0: number, day: number): number {
  return Math.min(day, daysInMonth(year, month0))
}

function isoDate(year: number, month0: number, day: number): string {
  const mm = String(month0 + 1).padStart(2, '0')
  const dd = String(day).padStart(2, '0')
  return `${year}-${mm}-${dd}`
}

/** Adds whole days to a Date, working in local calendar terms (no timezone/UTC drift). */
function addDays(date: Date, days: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  d.setDate(d.getDate() + days)
  return d
}

/** Parses an ISO 'YYYY-MM-DD' date string into calendar parts without going through a Date/timezone round-trip. */
function parseIsoDate(iso: string): { year: number; month0: number; day: number } {
  const [y, m, d] = iso.split('-').map(Number)
  return { year: y, month0: (m ?? 1) - 1, day: d ?? 1 }
}

/** Extracts the leading day-of-month number from a free-text due-date string like "5 Aug". */
export function parseDueDay(dueDate: string | undefined): number | null {
  if (!dueDate) return null
  const match = dueDate.trim().match(/^(\d{1,2})\b/)
  if (!match) return null
  const day = Number(match[1])
  return day >= 1 && day <= 31 ? day : null
}

/**
 * True when (year, month0) is a recurrence of a multi-month cadence (quarterly: every 3 months,
 * annual: every 12 months) anchored at the subscription's first renewal month — e.g. a quarterly
 * subscription renewing in August recurs in Nov/Feb/May/Aug every year after, not every month.
 */
function recursThisMonth(year: number, month0: number, anchor: Date, periodMonths: number): boolean {
  const monthsSinceAnchor = (year - anchor.getFullYear()) * 12 + (month0 - anchor.getMonth())
  return monthsSinceAnchor >= 0 && monthsSinceAnchor % periodMonths === 0
}

function subscriptionEvents(subs: Subscription[], year: number, month0: number, now: Date): RecurringEvent[] {
  const events: RecurringEvent[] = []
  for (const s of subs) {
    const next = addDays(now, s.renewsInDays)
    if (s.cadence === 'annual' || s.cadence === 'quarterly') {
      // Annual/quarterly subscriptions recur every 12/3 months in their renewal month, from the
      // first renewal onward — not just the single period computed from "now". Clamp the day the
      // same way the monthly branch does, for short-month renewal days (e.g. 29 Feb).
      const periodMonths = s.cadence === 'annual' ? 12 : 3
      if (recursThisMonth(year, month0, next, periodMonths)) {
        const day = clampDay(year, month0, next.getDate())
        events.push({ date: isoDate(year, month0, day), kind: 'subscription', label: s.name, amount: s.amount, currency: s.currency, owner: s.owner })
      }
      continue
    }
    // Monthly cadence recurs every month on the same day-of-month, clamped to shorter months.
    const day = clampDay(year, month0, next.getDate())
    events.push({ date: isoDate(year, month0, day), kind: 'subscription', label: s.name, amount: s.amount, currency: s.currency, owner: s.owner })
  }
  return events
}

function incomeEvents(income: IncomeEntry[], year: number, month0: number): RecurringEvent[] {
  const events: RecurringEvent[] = []
  for (const i of income) {
    if (!i.recurring) continue
    const { day: payDay } = parseIsoDate(i.date)
    const day = clampDay(year, month0, payDay)
    events.push({ date: isoDate(year, month0, day), kind: 'income', label: i.source, amount: i.amount, currency: i.currency, owner: i.owner })
  }
  return events
}

function cardDueEvents(accounts: Account[], transactions: Transaction[], year: number, month0: number): RecurringEvent[] {
  const events: RecurringEvent[] = []
  for (const a of accounts) {
    if (a.type !== 'credit_card') continue
    const dueDay = parseDueDay(a.dueDate)
    if (dueDay === null) continue
    const day = clampDay(year, month0, dueDay)
    const dueDateIso = isoDate(year, month0, day)
    // Balance as of the due date being VIEWED, not today's balance regardless of which month the
    // calendar cursor is on — filter to transactions up to (and including) that date (I11).
    const asOfDue = transactions.filter((t) => t.date <= dueDateIso)
    const balance = accountBalance(a, asOfDue)
    // A card in credit (balance >= 0) has nothing due — Math.abs'ing a positive balance would
    // invert it into a phantom bill (I11).
    if (balance >= 0) continue
    const owed = Math.abs(balance)
    events.push({ date: dueDateIso, kind: 'bill', label: `${a.name} due`, amount: owed, currency: a.currency, owner: a.owner })
  }
  return events
}

/** Builds every recurring event that falls within (year, month0) from real DB collections. */
export function monthEvents(year: number, month0: number, input: RecurringInputs, now: Date = new Date()): RecurringEvent[] {
  return [
    ...incomeEvents(input.income, year, month0),
    ...subscriptionEvents(input.subscriptions, year, month0, now),
    ...cardDueEvents(input.accounts, input.transactions, year, month0),
  ].sort((a, b) => a.date.localeCompare(b.date))
}

/** Rolls a month's events up into the commitments summary (all amounts in IDR). */
export function monthRollup(events: RecurringEvent[], fx: FxToIdr = getFxToIdr()): MonthRollup {
  let recurringIncome = 0
  let subscriptionsTotal = 0
  let subscriptionsCount = 0
  let cardDue = 0
  let cardDueDate: string | null = null

  for (const e of events) {
    const idr = toIdr(e.amount, e.currency, fx)
    if (e.kind === 'income') {
      recurringIncome += idr
    } else if (e.kind === 'subscription') {
      subscriptionsTotal += idr
      subscriptionsCount += 1
    } else {
      cardDue += idr
      if (cardDueDate === null || e.date < cardDueDate) cardDueDate = e.date
    }
  }

  const fixedBills = 0
  const freeAfterCommitments = recurringIncome - fixedBills - subscriptionsTotal - cardDue

  return { recurringIncome, fixedBills, subscriptionsTotal, subscriptionsCount, cardDue, cardDueDate, freeAfterCommitments }
}

/** Subscriptions sorted by cadence (monthly, then quarterly, then annual) then IDR-equivalent amount, descending. */
export function sortSubscriptionsByCadence(subs: Subscription[], fx: FxToIdr = getFxToIdr()): Subscription[] {
  const cadenceRank = { monthly: 0, quarterly: 1, annual: 2 } as const
  return [...subs].sort((a, b) => {
    if (a.cadence !== b.cadence) return cadenceRank[a.cadence] - cadenceRank[b.cadence]
    return toIdr(b.amount, b.currency, fx) - toIdr(a.amount, a.currency, fx)
  })
}
