import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  X,
  ArrowLeft,
  Delete,
  ShoppingCart,
  Coffee,
  Car,
  Repeat,
  Home as HomeIcon,
  Heart,
  MoreHorizontal,
  Camera,
  Users,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Screen } from '../components/Screen'
import { parseShorthandAmount, formatAmount } from '../data/currency'
import { members } from '../data/mockData'
import type { Account, Transaction } from '../data/mockData'
import { CATEGORIES } from '../data/categories'
import { putTransaction, putSubscription, newId } from '../data/db'
import { useCollection } from '../data/useCollection'
import { accountBalance } from '../data/aggregates'
import { useProfile } from '../theme/ProfileContext'

// Maps the icon keys on the shared CATEGORIES list (data/categories.ts) to their lucide-react component.
const CATEGORY_ICON_COMPONENT: Record<string, LucideIcon> = {
  'shopping-cart': ShoppingCart,
  utensils: Coffee,
  car: Car,
  repeat: Repeat,
  home: HomeIcon,
  'heart-pulse': Heart,
  'more-horizontal': MoreHorizontal,
}

// Quick-pick row shows the first four canonical categories; "More" reveals the rest.
const allCategories = CATEGORIES.map((c) => ({
  name: c.name,
  icon: CATEGORY_ICON_COMPONENT[c.icon] ?? MoreHorizontal,
  color: c.color,
}))
const categories = allCategories.slice(0, 4)
const moreCategories = allCategories.slice(4)

const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'k', '0', 'back']

export function QuickAdd() {
  const navigate = useNavigate()
  const { active } = useProfile()
  // Whoever is NOT the currently-active logger — used for "synced to ___" copy. members.me/wife
  // are fixed Bas/Tere identities (not tied to the active toggle), so this picks the other one.
  const partnerName = active === 'Bas' ? members.wife.name : members.me.name
  const { items: accounts } = useCollection<Account>('account')
  const { items: txns } = useCollection<Transaction>('transaction')
  const [raw, setRaw] = useState('45k')
  const [category, setCategory] = useState('Groceries')
  const [accountId, setAccountId] = useState('')
  const [note, setNote] = useState('')
  const [shared, setShared] = useState(false)
  const [showAllCategories, setShowAllCategories] = useState(false)
  const [recurring, setRecurring] = useState(false)
  const [cadence, setCadence] = useState<'monthly' | 'annual'>('monthly')

  useEffect(() => {
    if (!accountId && accounts.length > 0) setAccountId(accounts[0].id)
  }, [accounts, accountId])

  const parsed = parseShorthandAmount(raw)

  function pressKey(k: string) {
    if (k === 'back') {
      setRaw((r) => r.slice(0, -1))
    } else {
      setRaw((r) => (r + k).slice(0, 10))
    }
  }

  async function save() {
    if (parsed === null || parsed <= 0) return
    const cat = allCategories.find((c) => c.name === category)
    const merchantName = note.trim() || category

    if (recurring) {
      // Recurring expense: create a Subscription instead of a one-off expense — don't double-record.
      await putSubscription({
        id: newId('sub'),
        name: merchantName,
        initial: merchantName.charAt(0).toUpperCase(),
        color: cat?.color ?? '#8E8E99',
        amount: parsed,
        currency: 'IDR',
        renewsInDays: cadence === 'monthly' ? 30 : 365,
        owner: active,
        cadence,
      })
      navigate('/subscriptions')
      return
    }

    const selectedAccount = accounts.find((a) => a.id === accountId)
    await putTransaction({
      id: newId('txn'),
      merchant: merchantName,
      category,
      categoryColor: cat?.color ?? '#8E8E99',
      account: selectedAccount?.name ?? '',
      accountId: selectedAccount?.id ?? '',
      amount: -parsed,
      currency: 'IDR',
      date: new Date().toISOString().slice(0, 10),
      owner: active,
      source: 'manual',
      type: 'expense',
      shared,
    })
    navigate('/transactions')
  }

  return (
    <Screen>
      <div className="flex items-center justify-between">
        <Link to="/add">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-full border"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
          >
            <ArrowLeft size={18} strokeWidth={2} />
          </div>
        </Link>
        <div className="text-[16px] font-extrabold">Expense</div>
        <Link to="/">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-full border"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
          >
            <X size={17} strokeWidth={2} />
          </div>
        </Link>
      </div>

      <div className="mt-[26px] text-center">
        <div className="text-[13px]" style={{ color: 'var(--text-3)' }}>
          Amount · IDR
        </div>
        <div className="mt-1.5 text-[44px] font-extrabold tracking-[-1px] tnum">
          {parsed !== null ? formatAmount(parsed, 'IDR') : raw || 'Rp 0'}
        </div>
        {parsed !== null && raw && (
          <div
            className="mt-2 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px]"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-3)' }}
          >
            <span style={{ color: '#F6CE45', fontWeight: 700, fontFamily: 'ui-monospace, Menlo, monospace' }}>
              {raw}
            </span>
            parsed as {formatAmount(parsed, 'IDR')}
          </div>
        )}
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2 px-3">
        {keys.map((k) => (
          <button
            key={k}
            onClick={() => pressKey(k)}
            className="flex h-14 items-center justify-center rounded-[18px] border text-[20px] font-bold"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--border)',
              color: k === 'k' ? '#F6CE45' : k === 'back' ? 'var(--text-2)' : 'var(--text)',
              fontSize: k === 'k' ? 15 : undefined,
            }}
          >
            {k === 'back' ? <Delete size={20} strokeWidth={1.8} /> : k}
          </button>
        ))}
      </div>

      <div className="mt-[22px] text-[12px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
        Category
      </div>
      <div className="mt-2.5 grid grid-cols-4 gap-2.5">
        {(showAllCategories ? allCategories : categories).map((c) => {
          const active = c.name === category
          return (
            <button key={c.name} onClick={() => setCategory(c.name)} className="flex flex-col items-center gap-1.5">
              <div
                className="flex h-[52px] w-[52px] items-center justify-center rounded-full"
                style={{
                  background: `${c.color}24`,
                  color: c.color,
                  boxShadow: active ? '0 0 0 2px #B44CF6' : undefined,
                }}
              >
                <c.icon size={19} strokeWidth={1.8} />
              </div>
              <div className="text-[10.5px]" style={{ color: active ? 'var(--text)' : 'var(--text-3)', fontWeight: active ? 600 : 400 }}>
                {c.name}
              </div>
            </button>
          )
        })}
        {moreCategories.length > 0 && (
          <button
            onClick={() => setShowAllCategories((s) => !s)}
            className="flex flex-col items-center gap-1.5"
            aria-expanded={showAllCategories}
          >
            <div
              className="flex h-[52px] w-[52px] items-center justify-center rounded-full border"
              style={{ background: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-3)' }}
            >
              <MoreHorizontal size={18} strokeWidth={1.8} />
            </div>
            <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
              {showAllCategories ? 'Less' : 'More'}
            </div>
          </button>
        )}
      </div>

      {!recurring && (
        <>
          <div className="mt-5 text-[12px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
            From account
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {accounts
              .filter((a) => a.type !== 'pocket')
              .map((a) => {
                const isSelected = a.id === accountId
                return (
                  <button
                    key={a.id}
                    onClick={() => setAccountId(a.id)}
                    className="flex items-center gap-1.5 rounded-full border px-3.5 py-2.5 text-xs font-semibold"
                    style={
                      isSelected
                        ? { background: 'rgba(180,76,246,.16)', borderColor: '#B44CF6' }
                        : { background: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-2)', fontWeight: 400 }
                    }
                  >
                    {a.name}
                    {isSelected && (
                      <span className="tnum" style={{ color: 'var(--accent-link)' }}>
                        {' '}
                        {formatAmount(accountBalance(a, txns), a.currency)}
                      </span>
                    )}
                  </button>
                )
              })}
          </div>

          <button
            onClick={() => setShared((s) => !s)}
            className="mt-4 flex w-full items-center gap-3 rounded-[16px] border px-4 py-3.5 text-left"
            style={
              shared
                ? { background: 'rgba(180,76,246,.16)', borderColor: '#B44CF6' }
                : { background: 'var(--surface)', borderColor: 'var(--border)' }
            }
          >
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
              style={{ background: shared ? 'rgba(180,76,246,.24)' : 'var(--border)', color: shared ? '#B44CF6' : 'var(--text-3)' }}
            >
              <Users size={16} strokeWidth={1.8} />
            </div>
            <div className="flex-1">
              <div className="text-[13px] font-semibold">Shared / joint</div>
              <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
                Benefits both of you — shows up for {partnerName} too
              </div>
            </div>
            <div
              className="flex h-6 w-11 shrink-0 items-center rounded-full px-[3px] transition-colors"
              style={{ background: shared ? '#B44CF6' : 'var(--border-strong)' }}
            >
              <div
                className="h-[18px] w-[18px] rounded-full bg-white transition-transform"
                style={{ transform: shared ? 'translateX(20px)' : 'translateX(0)' }}
              />
            </div>
          </button>
        </>
      )}

      <button
        onClick={() => setRecurring((r) => !r)}
        className="mt-4 flex w-full items-center gap-3 rounded-[16px] border px-4 py-3.5 text-left"
        style={
          recurring
            ? { background: 'rgba(251,146,60,.16)', borderColor: '#FB923C' }
            : { background: 'var(--surface)', borderColor: 'var(--border)' }
        }
      >
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
          style={{ background: recurring ? 'rgba(251,146,60,.24)' : 'var(--border)', color: recurring ? '#FB923C' : 'var(--text-3)' }}
        >
          <Repeat size={16} strokeWidth={1.8} />
        </div>
        <div className="flex-1">
          <div className="text-[13px] font-semibold">Recurring?</div>
          <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
            Track as a subscription instead of a one-off expense
          </div>
        </div>
        <div
          className="flex h-6 w-11 shrink-0 items-center rounded-full px-[3px] transition-colors"
          style={{ background: recurring ? '#FB923C' : 'var(--border-strong)' }}
        >
          <div
            className="h-[18px] w-[18px] rounded-full bg-white transition-transform"
            style={{ transform: recurring ? 'translateX(20px)' : 'translateX(0)' }}
          />
        </div>
      </button>
      {recurring && (
        <div className="mt-2.5 flex gap-2">
          {(['monthly', 'annual'] as const).map((c) => {
            const active = c === cadence
            return (
              <button
                key={c}
                onClick={() => setCadence(c)}
                className="flex-1 rounded-[14px] border px-3.5 py-2.5 text-center text-xs font-semibold capitalize"
                style={
                  active
                    ? { background: 'rgba(251,146,60,.16)', borderColor: '#FB923C', color: '#FB923C' }
                    : { background: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-2)', fontWeight: 400 }
                }
              >
                {c}
              </button>
            )
          })}
        </div>
      )}

      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Add note…"
        rows={1}
        className="mt-4 w-full resize-none rounded-[18px] border px-4 py-3.5 text-[13px] outline-none"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
      />

      <div className="mt-4.5 flex gap-2.5">
        <Link to="/receipt-scan">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-full border"
            style={{ background: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text)' }}
          >
            <Camera size={20} strokeWidth={1.8} />
          </div>
        </Link>
        <button
          onClick={save}
          className="flex h-14 flex-1 items-center justify-center rounded-full text-[15px] font-bold text-white shadow-[0_10px_26px_rgba(124,58,237,0.4)]"
          style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
        >
          {recurring ? 'Save subscription' : 'Save expense'}
        </button>
      </div>
      <div className="mt-3 text-center text-[10.5px]" style={{ color: 'var(--text-3)' }}>
        Saved &amp; synced to {partnerName} · quiet toast, no modal
      </div>
    </Screen>
  )
}
