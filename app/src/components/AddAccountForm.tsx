import { useState } from 'react'
import { Landmark, CreditCard, Wallet, Layers, Banknote, Check, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Surface } from './Screen'
import { parseShorthandAmount, type CurrencyCode } from '../data/currency'
import type { Account } from '../data/mockData'
import { putAccount } from '../data/db'

const TYPES: { value: Account['type']; label: string; icon: LucideIcon; color: string }[] = [
  { value: 'bank', label: 'Bank', icon: Landmark, color: '#60A5FA' },
  { value: 'credit_card', label: 'Credit card', icon: CreditCard, color: '#F87171' },
  { value: 'pocket', label: 'Pocket', icon: Layers, color: '#F6CE45' },
  { value: 'emoney', label: 'E-money', icon: Wallet, color: '#34D399' },
  { value: 'cash', label: 'Cash', icon: Banknote, color: 'var(--text-2)' },
]

const CURRENCIES: CurrencyCode[] = ['IDR', 'USD', 'JPY', 'SGD', 'CNY']

function typeMeta(t: Account['type']) {
  return TYPES.find((x) => x.value === t) ?? TYPES[0]
}

/**
 * The single account-creation flow, shared by Settings ("Accounts & cards") and Accounts so
 * there is exactly one place that knows how to build an `Account` doc and write it. Callers
 * supply the current account list (for the pocket "inside which bank" picker) and are notified
 * once the write completes so they can refresh their own view and close the form.
 */
export function AddAccountForm({
  accounts,
  onAdded,
  onCancel,
  className = 'mt-3.5',
}: {
  accounts: Account[]
  onAdded: () => void
  onCancel: () => void
  className?: string
}) {
  const [type, setType] = useState<Account['type']>('bank')
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState<CurrencyCode>('IDR')
  const [owner, setOwner] = useState<'Bas' | 'Tere'>('Bas')
  const [parentId, setParentId] = useState('')
  const [creditLimitText, setCreditLimitText] = useState('')

  const banks = accounts.filter((a) => a.type === 'bank')
  const parsedCreditLimit = parseShorthandAmount(creditLimitText)
  const canSave = !!name.trim() && (type !== 'credit_card' || (parsedCreditLimit !== null && parsedCreditLimit > 0))

  async function save() {
    if (!canSave) return
    const meta = typeMeta(type)
    const account: Account = {
      id: `${type}-${Date.now()}`,
      name: name.trim(),
      institution: name.trim(),
      masked: '',
      type,
      currency,
      balance: 0,
      openingBalance: 0,
      owner,
      color: meta.color,
      ...(type === 'pocket' && parentId ? { parentId } : {}),
      ...(type === 'credit_card' ? { creditLimit: parsedCreditLimit! } : {}),
    }
    await putAccount(account)
    setName('')
    setParentId('')
    setCreditLimitText('')
    onAdded()
  }

  return (
    <Surface className={className}>
      <div className="flex items-center justify-between">
        <div className="text-[14px] font-bold">New account</div>
        <button onClick={onCancel} style={{ color: 'var(--text-3)' }}>
          <X size={18} strokeWidth={2} />
        </button>
      </div>

      <div className="mt-3 text-[11px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
        Type
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {TYPES.map((t) => {
          const active = t.value === type
          return (
            <button
              key={t.value}
              onClick={() => setType(t.value)}
              className="flex flex-col items-center gap-1.5 rounded-[14px] border py-2.5"
              style={
                active
                  ? { borderColor: '#B44CF6', background: 'rgba(180,76,246,.12)' }
                  : { borderColor: 'var(--border)', background: 'var(--surface-2)' }
              }
            >
              <t.icon size={18} strokeWidth={1.8} color={t.color} />
              <span className="text-[10.5px] font-semibold">{t.label}</span>
            </button>
          )
        })}
      </div>

      <div className="mt-4 text-[11px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
        Name
      </div>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={type === 'pocket' ? 'Emergency, Trip Jepang…' : type === 'emoney' ? 'GoPay, OVO, ShopeePay…' : 'BCA Utama, Jenius…'}
        className="mt-2 w-full rounded-[14px] border px-4 py-3 text-[14px] outline-none"
        style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
      />

      {type === 'pocket' && (
        <>
          <div className="mt-4 text-[11px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
            Inside which bank
          </div>
          <select
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            className="mt-2 w-full rounded-[14px] border px-4 py-3 text-[14px] outline-none"
            style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
          >
            <option value="">Select a bank…</option>
            {banks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </>
      )}

      {type === 'credit_card' && (
        <>
          <div className="mt-4 text-[11px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
            Credit limit
          </div>
          <input
            value={creditLimitText}
            onChange={(e) => setCreditLimitText(e.target.value)}
            placeholder="25m"
            className="mt-2 w-full rounded-[14px] border px-4 py-3 text-[14px] tnum outline-none"
            style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
          />
          <div className="mt-1.5 text-[11px]" style={{ color: 'var(--text-3)' }}>
            Required — used to show how much of the card is used up.
          </div>
        </>
      )}

      <div className="mt-4 flex gap-3">
        <div className="flex-1">
          <div className="text-[11px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
            Currency
          </div>
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
            className="mt-2 w-full rounded-[14px] border px-4 py-3 text-[14px] outline-none"
            style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="flex-1">
          <div className="text-[11px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
            Owner
          </div>
          <div className="mt-2 flex gap-2">
            {(['Bas', 'Tere'] as const).map((o) => (
              <button
                key={o}
                onClick={() => setOwner(o)}
                className="flex-1 rounded-[14px] border py-3 text-[13px] font-semibold"
                style={
                  o === owner
                    ? { borderColor: '#B44CF6', background: 'rgba(180,76,246,.12)', color: 'var(--text)' }
                    : { borderColor: 'var(--border)', background: 'var(--surface-2)', color: 'var(--text-2)' }
                }
              >
                {o}
              </button>
            ))}
          </div>
        </div>
      </div>

      <button
        onClick={() => void save()}
        disabled={!canSave}
        className="mt-5 flex h-13 w-full items-center justify-center gap-2 rounded-full py-3.5 text-[14px] font-bold text-white shadow-[0_10px_26px_rgba(124,58,237,0.4)] disabled:opacity-40"
        style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
      >
        <Check size={18} strokeWidth={2.4} /> Add {typeMeta(type).label.toLowerCase()}
      </button>
    </Surface>
  )
}
