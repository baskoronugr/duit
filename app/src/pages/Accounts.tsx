import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, ChevronDown, CreditCard as CardIcon } from 'lucide-react'
import { Screen, Surface } from '../components/Screen'
import { OwnerFilter, type Owner } from '../components/OwnerFilter'
import { ProgressBar } from '../components/ProgressBar'
import { AddAccountForm } from '../components/AddAccountForm'
import { formatAmount } from '../data/currency'
import { members, type Account, type Transaction } from '../data/mockData'
import { useCollection } from '../data/useCollection'
import { accountBalance, moneyMap, liveInputs, creditCardUsage, type MoneyMapEntry, type MoneyMapPocket } from '../data/aggregates'
import { toIdr } from '../data/derive'
import { usePrices } from '../data/PricesContext'
import { parseDueDay } from '../data/recurring'

/** Same date-only formatting as the Dashboard/Analysis FX labels — falls back when prices haven't synced yet. */
function formatFxDate(fetchedAt: number | null): string {
  if (!fetchedAt) return 'pending first sync'
  return new Date(fetchedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Days remaining until the credit card's due day-of-month, rolling over to next month once
 *  the day has passed this month. `dueDate` is free text like "5 Aug" — only the leading day
 *  number is meaningful (see `parseDueDay`); the month text is illustrative, same as recurring.ts. */
function daysUntilDue(dueDate: string | undefined, now: Date): number | null {
  const day = parseDueDay(dueDate)
  if (day === null) return null
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const daysInThisMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  let due = new Date(now.getFullYear(), now.getMonth(), Math.min(day, daysInThisMonth))
  if (due < startOfToday) {
    const y = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear()
    const m = (now.getMonth() + 1) % 12
    const daysInNextMonth = new Date(y, m + 1, 0).getDate()
    due = new Date(y, m, Math.min(day, daysInNextMonth))
  }
  return Math.round((due.getTime() - startOfToday.getTime()) / 86_400_000)
}

/** Same type -> label/colour mapping as Settings' "Your accounts" list, for consistency across the two screens. */
const TYPE_LABEL: Record<Account['type'], string> = {
  bank: 'bank',
  pocket: 'pocket',
  emoney: 'e-money',
  cash: 'cash',
  credit_card: 'credit card',
}
const TYPE_COLOR: Record<Account['type'], string> = {
  bank: '#60A5FA',
  pocket: '#F6CE45',
  emoney: '#34D399',
  cash: 'var(--text-2)',
  credit_card: '#F87171',
}

export function Accounts() {
  const navigate = useNavigate()
  const [owner, setOwner] = useState<Owner>('All')
  const [fanned, setFanned] = useState(false)
  const [adding, setAdding] = useState(false)
  const { items: accounts, reload: reloadAccounts } = useCollection<Account>('account')
  const { items: txns } = useCollection<Transaction>('transaction')
  const { meta } = usePrices()
  const { fx } = liveInputs()
  const fxDateLabel = formatFxDate(meta.fetchedAt)

  // Owner-filtered accounts, full (unfiltered) txns for balance derivation — same pattern as the
  // Dashboard: an account's ledger includes every transaction that touched it regardless of who
  // is filtered, only *which accounts* appear is owner-scoped. The hero card and credit-card
  // panel below must respect this same filter (I10) — they used to read from the unfiltered
  // `accounts` list, so switching the filter to Tere still showed Bas's card.
  const ownedAccounts = owner === 'All' ? accounts : accounts.filter((a) => a.owner === owner)
  const map = moneyMap(ownedAccounts, txns, fx)

  // Hero card: the owner-filtered bank account with the largest IDR-equivalent balance. Real
  // data, no hardcoded seed id — `undefined` when the current filter has no bank account at all,
  // handled below with an empty state instead of a fake Rp 0 card.
  const bankCandidates = ownedAccounts.filter((a) => a.type === 'bank')
  const hero = bankCandidates.reduce<Account | undefined>((best, a) => {
    if (!best) return a
    return toIdr(accountBalance(a, txns), a.currency, fx) > toIdr(accountBalance(best, txns), best.currency, fx) ? a : best
  }, undefined)
  const card = ownedAccounts.find((a) => a.type === 'credit_card')
  const heroBalance = hero ? accountBalance(hero, txns) : 0
  const heroBalanceIdr = hero ? toIdr(heroBalance, hero.currency, fx) : 0
  const cardBalance = card ? accountBalance(card, txns) : 0
  const cardDueDays = card ? daysUntilDue(card.dueDate, new Date()) : null

  // Other bank/credit-card accounts (besides the ones already shown in the hero card and the
  // dedicated credit-card panel below) — fanned out behind the hero card. Real, owner-filtered
  // accounts only.
  const stackAccounts = ownedAccounts.filter(
    (a) => (a.type === 'bank' || a.type === 'credit_card') && a.id !== hero?.id && a.id !== card?.id,
  )
  const stackCount = stackAccounts.length
  const heroTop = fanned ? stackCount * 100 : stackCount * 35
  const stackHeight = fanned ? stackCount * 100 + 220 : heroTop + 180

  return (
    <Screen>
      <div className="flex items-center justify-between">
        <div className="text-[18px] font-extrabold">Accounts</div>
        <button
          onClick={() => setAdding(true)}
          className="flex items-center gap-1.5 rounded-full px-3.5 py-2.5 text-xs font-bold"
          style={{ background: 'var(--nav-pill)', color: 'var(--nav-pill-ink)' }}
        >
          <Plus size={14} strokeWidth={2.4} /> Add account
        </button>
      </div>

      {adding && (
        <AddAccountForm
          accounts={accounts}
          onAdded={() => {
            void reloadAccounts()
            setAdding(false)
          }}
          onCancel={() => setAdding(false)}
          className="mt-[18px]"
        />
      )}

      <OwnerFilter value={owner} onChange={setOwner} />

      <div className="mt-[18px]">
        <div className="text-xs" style={{ color: 'var(--text-3)' }}>
          Total money
        </div>
        <div className="mt-1 text-[28px] font-extrabold tracking-[-0.5px] tnum">≈ {formatAmount(map.totalIdr, 'IDR')}</div>
        <div className="mt-0.5 text-[11px] tnum" style={{ color: 'var(--text-3)' }}>
          IDR + USD consolidated · FX {fxDateLabel}
        </div>
      </div>

      {/* Card stack */}
      {hero ? (
        stackCount > 0 ? (
          <>
            <button
              onClick={() => setFanned((f) => !f)}
              className="relative mt-[18px] block w-full text-left"
              style={{ height: stackHeight }}
            >
              {stackAccounts.map((a, i) => {
                const color = TYPE_COLOR[a.type]
                return (
                  <div
                    key={a.id}
                    className="absolute rounded-[24px] px-[18px] py-3.5 text-[12.5px] font-bold text-white transition-all duration-300"
                    style={{
                      left: fanned ? 12 : i === 0 ? 24 : 12,
                      right: fanned ? 12 : i === 0 ? 24 : 12,
                      top: fanned ? i * 100 : i * 34,
                      height: 180,
                      background: color,
                      zIndex: i + 1,
                      display: 'flex',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>{a.name}</span>
                    <span className="tnum tracking-[1.5px]">
                      {a.masked}
                      {a.currency !== 'IDR' && (
                        <span
                          className="ml-1.5 rounded px-1 py-0.5 text-[9px] tracking-normal"
                          style={{ background: 'rgba(255,255,255,.1)' }}
                        >
                          {a.currency}
                        </span>
                      )}
                    </span>
                  </div>
                )
              })}
              <HeroCard account={hero} balance={heroBalance} balanceIdr={heroBalanceIdr} top={heroTop} zIndex={stackCount + 1} animated />
            </button>
            <div className="mt-2.5 text-center text-[10.5px]" style={{ color: 'var(--text-3)' }}>
              tap the stack to fan
            </div>
          </>
        ) : (
          <div className="relative mt-[18px]" style={{ height: 180 }}>
            <HeroCard account={hero} balance={heroBalance} balanceIdr={heroBalanceIdr} top={0} />
          </div>
        )
      ) : (
        <Surface className="mt-[18px] flex flex-col items-center gap-1 !py-8 text-center">
          <div className="text-[13px] font-semibold">No bank account to feature</div>
          <div className="text-[11.5px]" style={{ color: 'var(--text-3)' }}>
            {owner === 'All' ? 'Add a bank account to see it here.' : `${owner} has no bank account for this filter.`}
          </div>
        </Surface>
      )}

      {/* Money map */}
      {map.entries.length === 0 ? (
        <Surface className="mt-[18px] flex flex-col items-center gap-1 !py-8 text-center">
          <div className="text-[13px] font-semibold">No accounts to show</div>
          <div className="text-[11.5px]" style={{ color: 'var(--text-3)' }}>
            {owner === 'All' ? 'Add an account to see it here.' : `${owner} has no accounts for this filter.`}
          </div>
        </Surface>
      ) : (
        <Surface className="mt-[18px] !px-[18px] !py-1.5">
          {map.entries.map((entry, i) => (
            <MoneyMapEntryRows
              key={entry.account.id}
              entry={entry}
              last={i === map.entries.length - 1}
              onNavigate={navigate}
            />
          ))}
        </Surface>
      )}

      {/* Credit card */}
      {card && (
        <>
          <div className="mt-4 text-xs font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
            Credit cards
          </div>
          <Surface className="mt-2.5" style={{ borderColor: 'rgba(248,113,113,.25)', containerType: 'inline-size' }}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px]"
                  style={{ background: 'rgba(248,113,113,.14)', color: '#F87171' }}
                >
                  <CardIcon size={17} strokeWidth={1.8} />
                </div>
                <div>
                  <div className="text-[13.5px] font-bold">{card.name}</div>
                  <div className="text-[11px] tracking-[1px] tnum" style={{ color: 'var(--text-3)' }}>
                    {card.masked}
                  </div>
                </div>
              </div>
              <div className="min-w-0 text-right">
                <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
                  owed
                </div>
                <div
                  className="truncate font-extrabold tnum"
                  style={{ color: 'var(--text-neg)', fontSize: 'clamp(13px, 10px + 2.5cqw, 15px)' }}
                >
                  {formatAmount(Math.abs(cardBalance), 'IDR')}
                </div>
              </div>
            </div>
            {(() => {
              const usage = creditCardUsage(cardBalance, card.creditLimit)
              return usage ? (
                <>
                  <div className="mt-3.5">
                    <ProgressBar percent={usage.percent} color="#B44CF6" height={6} />
                  </div>
                  <div className="mt-[7px] flex justify-between text-[10.5px] tnum" style={{ color: 'var(--text-3)' }}>
                    {/* usage is only non-null when card.creditLimit was defined and > 0 (see
                        creditCardUsage) — reconstruct the limit from usage's own guaranteed-defined
                        numbers instead of re-reading that optional field with a `!` assertion. */}
                    <div>{Math.round(usage.percent)}% of {formatAmount(usage.available + Math.abs(cardBalance), 'IDR')} limit</div>
                    <div>available {formatAmount(usage.available, 'IDR')}</div>
                  </div>
                </>
              ) : (
                <div className="mt-3.5 text-[11px]" style={{ color: '#F59E0B' }}>
                  No credit limit set —{' '}
                  <Link to={`/accounts/${card.id}/edit`} style={{ textDecoration: 'underline' }}>
                    add one
                  </Link>{' '}
                  to see utilization.
                </div>
              )
            })()}
            <div className="mt-3 flex items-center justify-between">
              <div
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-bold"
                style={{ background: 'rgba(245,158,11,.14)', color: '#F59E0B' }}
              >
                due {card.dueDate}
                {cardDueDays !== null ? ` · ${cardDueDays} day${cardDueDays === 1 ? '' : 's'}` : ''}
              </div>
              <button
                onClick={() => navigate(`/add/transfer?to=${card.id}`)}
                className="rounded-full px-3.5 py-2 text-[11.5px] font-bold"
                style={{ background: 'var(--nav-pill)', color: 'var(--nav-pill-ink)' }}
              >
                Pay bill
              </button>
            </div>
          </Surface>
        </>
      )}

    </Screen>
  )
}

/** The hero card at the top of the stack — a real account, chosen dynamically by `hero` above
 *  rather than a hardcoded seed id, with real display strings (name/masked/currency/owner).
 *  Shared between the "has other accounts to fan" and "nothing else to stack" render paths so
 *  the markup exists in exactly one place. */
function HeroCard({
  account,
  balance,
  balanceIdr,
  top,
  zIndex,
  animated,
}: {
  account: Account
  balance: number
  balanceIdr: number
  top: number
  zIndex?: number
  animated?: boolean
}) {
  const owner = members[account.owner === 'Tere' ? 'wife' : 'me']
  return (
    <div
      className={`absolute rounded-[24px] p-5 shadow-[0_18px_44px_rgba(124,58,237,0.4)] ${animated ? 'transition-all duration-300' : ''}`}
      style={{
        left: 0,
        right: 0,
        top,
        height: 180,
        background: 'linear-gradient(140deg,#B44CF6,#7C3AED)',
        zIndex,
        containerType: 'inline-size',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="truncate text-sm font-bold text-white">{account.name}</div>
        {account.masked && (
          <div className="shrink-0 text-[13px] font-semibold tracking-[2px] tnum text-white/90">{account.masked}</div>
        )}
      </div>
      <div className="mt-5.5 text-[11.5px] text-white/75">Balance</div>
      <div className="mt-0.5 truncate font-extrabold tnum text-white" style={{ fontSize: 'clamp(18px, 12px + 4.5cqw, 28px)' }}>
        {formatAmount(balance, account.currency)}
      </div>
      {account.currency !== 'IDR' && (
        <div className="mt-0.5 text-[11px] tnum text-white/70">≈ {formatAmount(balanceIdr, 'IDR')}</div>
      )}
      <div className="mt-3.5 flex items-center justify-between">
        <div className="text-[11.5px] text-white/80">{account.owner}</div>
        <div
          className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-extrabold text-white"
          style={{ background: owner.color }}
        >
          {owner.initial}
        </div>
      </div>
    </div>
  )
}

/** Renders one money-map entry (a top-level liquid account) plus its nested pocket rows. */
function MoneyMapEntryRows({
  entry,
  last,
  onNavigate,
}: {
  entry: MoneyMapEntry
  last: boolean
  onNavigate: (path: string) => void
}) {
  const { account, pockets } = entry
  const color = TYPE_COLOR[account.type]
  const bg = account.type === 'cash' ? 'var(--track)' : `${color}26`
  const sub =
    pockets.length > 0
      ? `${pockets.length} pocket${pockets.length === 1 ? '' : 's'}`
      : `${account.owner} · ${TYPE_LABEL[account.type]}`

  return (
    <>
      <MoneyMapRow
        initial={account.name.charAt(0).toUpperCase()}
        color={color}
        bg={bg}
        name={account.name}
        tag={account.currency !== 'IDR' ? account.currency : undefined}
        sub={sub}
        amount={formatAmount(entry.balance, account.currency)}
        subAmount={account.currency !== 'IDR' ? `≈ ${formatAmount(entry.balanceIdr, 'IDR')}` : undefined}
        negative={entry.balance < 0}
        expandable={pockets.length > 0}
        last={last && pockets.length === 0}
        onClick={() => onNavigate(`/accounts/${account.id}/edit`)}
      />
      {pockets.map((pocket, i) => (
        <PocketRow
          key={pocket.account.id}
          pocket={pocket}
          parentOwner={account.owner}
          last={last && i === pockets.length - 1}
          onClick={() => onNavigate(`/accounts/${pocket.account.id}/edit`)}
        />
      ))}
    </>
  )
}

function MoneyMapRow({
  initial,
  color,
  bg,
  name,
  sub,
  tag,
  amount,
  subAmount,
  negative,
  expandable,
  last,
  onClick,
}: {
  initial: string
  color: string
  bg: string
  name: string
  sub: string
  tag?: string
  amount: string
  subAmount?: string
  negative?: boolean
  expandable?: boolean
  last?: boolean
  onClick: () => void
}) {
  return (
    <div
      onClick={onClick}
      className="flex cursor-pointer items-center gap-3 py-3"
      style={!last ? { borderBottom: '1px solid var(--border)' } : undefined}
    >
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] text-xs font-extrabold"
        style={{ background: bg, color }}
      >
        {initial}
      </div>
      <div className="flex-1">
        <div className="text-[13.5px] font-bold">
          {name}
          {tag && (
            <span
              className="ml-1.5 rounded px-1 py-0.5 text-[9px] font-bold"
              style={{ background: 'var(--track)', color: 'var(--text-3)' }}
            >
              {tag}
            </span>
          )}
        </div>
        <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
          {sub}
        </div>
      </div>
      <div className={subAmount ? 'text-right' : ''}>
        <div className="text-[13.5px] font-bold tnum" style={negative ? { color: 'var(--text-neg)' } : undefined}>
          {amount}
        </div>
        {subAmount && (
          <div className="text-[10px] tnum" style={{ color: 'var(--text-3)' }}>
            {subAmount}
          </div>
        )}
      </div>
      {expandable && <ChevronDown size={16} color="var(--text-3)" />}
    </div>
  )
}

function PocketRow({
  pocket,
  parentOwner,
  last,
  onClick,
}: {
  pocket: MoneyMapPocket
  parentOwner: Account['owner']
  last?: boolean
  onClick: () => void
}) {
  const { account, balance, balanceIdr } = pocket
  const sub =
    account.owner === parentOwner ? TYPE_LABEL[account.type] : `${account.owner} · ${TYPE_LABEL[account.type]}`
  return (
    <div
      onClick={onClick}
      className="flex cursor-pointer items-center gap-3 py-2.5 pl-[22px]"
      style={!last ? { borderBottom: '1px solid var(--border)' } : undefined}
    >
      <div className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: 'var(--track)' }} />
      <div className="flex-1">
        <div className="text-[12.5px] font-semibold" style={{ color: 'var(--text-2)' }}>
          {account.name}
          {account.currency !== 'IDR' && (
            <span
              className="ml-1.5 rounded px-1 py-0.5 text-[9px] font-bold"
              style={{ background: 'var(--track)', color: 'var(--text-3)' }}
            >
              {account.currency}
            </span>
          )}
        </div>
        <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
          {sub}
        </div>
      </div>
      <div className={account.currency !== 'IDR' ? 'text-right' : ''}>
        <div
          className="text-[12.5px] font-semibold tnum"
          style={{ color: balance < 0 ? 'var(--text-neg)' : 'var(--text-2)' }}
        >
          {formatAmount(balance, account.currency)}
        </div>
        {account.currency !== 'IDR' && (
          <div className="text-[10px] tnum" style={{ color: 'var(--text-3)' }}>
            ≈ {formatAmount(balanceIdr, 'IDR')}
          </div>
        )}
      </div>
    </div>
  )
}
