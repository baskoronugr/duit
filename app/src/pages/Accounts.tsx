import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, ChevronDown, CreditCard as CardIcon } from 'lucide-react'
import { Screen, Surface } from '../components/Screen'
import { OwnerFilter, type Owner } from '../components/OwnerFilter'
import { ProgressBar } from '../components/ProgressBar'
import { formatAmount } from '../data/currency'
import type { Account, Transaction } from '../data/mockData'
import { useCollection } from '../data/useCollection'
import { accountBalance, moneyMap, liveInputs, type MoneyMapEntry, type MoneyMapPocket } from '../data/aggregates'
import { usePrices } from '../data/PricesContext'

/** Same date-only formatting as the Dashboard/Analysis FX labels — falls back when prices haven't synced yet. */
function formatFxDate(fetchedAt: number | null): string {
  if (!fetchedAt) return 'pending first sync'
  return new Date(fetchedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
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

const stackCards = [
  { name: 'Jenius', masked: '**** 8843', tag: 'USD', bg: '#26262D', ink: '#C9C9D1', top: 0, z: 1 },
  { name: 'Bank Jago', masked: '**** 5087', tag: null, bg: '#F6CE45', ink: '#191400', top: 34, z: 2 },
]

export function Accounts() {
  const navigate = useNavigate()
  const [owner, setOwner] = useState<Owner>('All')
  const [fanned, setFanned] = useState(false)
  const { items: accounts } = useCollection<Account>('account')
  const { items: txns } = useCollection<Transaction>('transaction')
  const { meta } = usePrices()
  const { fx } = liveInputs()
  const fxDateLabel = formatFxDate(meta.fetchedAt)
  const bca = accounts.find((a) => a.id === 'bca-utama')
  const card = accounts.find((a) => a.type === 'credit_card')
  const bcaBalance = bca ? accountBalance(bca, txns) : 0
  const cardBalance = card ? accountBalance(card, txns) : 0

  // Owner-filtered accounts, full (unfiltered) txns for balance derivation — same pattern as the
  // Dashboard: an account's ledger includes every transaction that touched it regardless of who
  // is filtered, only *which accounts* appear is owner-scoped.
  const ownedAccounts = owner === 'All' ? accounts : accounts.filter((a) => a.owner === owner)
  const map = moneyMap(ownedAccounts, txns, fx)

  return (
    <Screen>
      <div className="flex items-center justify-between">
        <div className="text-[18px] font-extrabold">Accounts</div>
        <button
          className="flex items-center gap-1.5 rounded-full px-3.5 py-2.5 text-xs font-bold"
          style={{ background: 'var(--nav-pill)', color: 'var(--nav-pill-ink)' }}
        >
          <Plus size={14} strokeWidth={2.4} /> Add account
        </button>
      </div>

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
      <button
        onClick={() => setFanned((f) => !f)}
        className="relative mt-[18px] block w-full text-left"
        style={{ height: fanned ? 420 : 250 }}
      >
        {stackCards.map((c, i) => (
          <div
            key={c.name}
            className="absolute rounded-[24px] px-[18px] py-3.5 text-[12.5px] font-bold transition-all duration-300"
            style={{
              left: fanned ? 12 : i === 0 ? 24 : 12,
              right: fanned ? 12 : i === 0 ? 24 : 12,
              top: fanned ? i * 100 : c.top,
              height: 180,
              background: c.bg,
              color: c.ink,
              zIndex: c.z,
              display: 'flex',
              justifyContent: 'space-between',
            }}
          >
            <span>{c.name}</span>
            <span className="tnum tracking-[1.5px]">
              {c.masked}
              {c.tag && (
                <span
                  className="ml-1.5 rounded px-1 py-0.5 text-[9px] tracking-normal"
                  style={{ background: 'rgba(255,255,255,.1)' }}
                >
                  {c.tag}
                </span>
              )}
            </span>
          </div>
        ))}
        <div
          className="absolute rounded-[24px] p-5 shadow-[0_18px_44px_rgba(124,58,237,0.4)] transition-all duration-300"
          style={{
            left: 0,
            right: 0,
            top: fanned ? 200 : 70,
            height: 180,
            background: 'linear-gradient(140deg,#B44CF6,#7C3AED)',
            zIndex: 3,
            containerType: 'inline-size',
          }}
        >
          <div className="flex items-center justify-between">
            <div className="text-sm font-bold text-white">BCA</div>
            <div className="text-[13px] font-semibold tracking-[2px] tnum text-white/90">**** 4482</div>
          </div>
          <div className="mt-5.5 text-[11.5px] text-white/75">Balance</div>
          <div
            className="mt-0.5 truncate font-extrabold tnum text-white"
            style={{ fontSize: 'clamp(18px, 12px + 4.5cqw, 28px)' }}
          >
            {formatAmount(bcaBalance, 'IDR')}
          </div>
          <div className="mt-3.5 flex items-center justify-between">
            <div className="text-[11.5px] text-white/80">Bas · shared use</div>
            <div className="flex">
              <div className="h-6 w-6 rounded-full bg-white/90" />
              <div className="-ml-2.5 h-6 w-6 rounded-full bg-black/45" />
            </div>
          </div>
        </div>
      </button>
      <div className="mt-2.5 text-center text-[10.5px]" style={{ color: 'var(--text-3)' }}>
        tap the stack to fan · swipe to switch card
      </div>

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
            <div className="mt-3.5">
              <ProgressBar percent={(Math.abs(cardBalance) / card.creditLimit!) * 100} color="#B44CF6" height={6} />
            </div>
            <div className="mt-[7px] flex justify-between text-[10.5px] tnum" style={{ color: 'var(--text-3)' }}>
              <div>{Math.round((Math.abs(cardBalance) / card.creditLimit!) * 100)}% of {formatAmount(card.creditLimit!, 'IDR')} limit</div>
              <div>available {formatAmount(card.creditLimit! - Math.abs(cardBalance), 'IDR')}</div>
            </div>
            <div className="mt-3 flex items-center justify-between">
              <div
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-bold"
                style={{ background: 'rgba(245,158,11,.14)', color: '#F59E0B' }}
              >
                due {card.dueDate} · 17 days
              </div>
              <button className="rounded-full px-3.5 py-2 text-[11.5px] font-bold" style={{ background: 'var(--nav-pill)', color: 'var(--nav-pill-ink)' }}>
                Pay bill
              </button>
            </div>
          </Surface>
        </>
      )}

    </Screen>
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
      <div className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: '#3A3A44' }} />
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
