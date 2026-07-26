import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AddShell, FieldLabel, TextInput, OwnerToggle, SaveButton } from '../components/AddShell'
import { Screen } from '../components/Screen'
import { parseShorthandAmount, formatAmount, type CurrencyCode } from '../data/currency'
import { putAccount, deleteAccount } from '../data/db'
import { useCollection } from '../data/useCollection'
import type { Account } from '../data/mockData'

const TYPES: { value: Account['type']; label: string }[] = [
  { value: 'bank', label: 'Bank' },
  { value: 'pocket', label: 'Pocket' },
  { value: 'emoney', label: 'E-money' },
  { value: 'cash', label: 'Cash' },
  { value: 'credit_card', label: 'Credit card' },
]

const CURRENCIES: CurrencyCode[] = ['IDR', 'USD', 'JPY', 'SGD', 'CNY']

export function EditAccount() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { items: accounts, loading } = useCollection<Account>('account')
  const original = useMemo(() => accounts.find((a) => a.id === id), [accounts, id])

  const [name, setName] = useState('')
  const [institution, setInstitution] = useState('')
  const [masked, setMasked] = useState('')
  const [type, setType] = useState<Account['type']>('bank')
  const [currency, setCurrency] = useState<CurrencyCode>('IDR')
  const [owner, setOwner] = useState('Bas')
  const [color, setColor] = useState('#60A5FA')
  const [openingBalanceText, setOpeningBalanceText] = useState('')
  const [creditLimitText, setCreditLimitText] = useState('')
  const [dueDate, setDueDate] = useState('')
  const initialized = useRef(false)

  useEffect(() => {
    if (original && !initialized.current) {
      initialized.current = true
      setName(original.name)
      setInstitution(original.institution)
      setMasked(original.masked)
      setType(original.type)
      setCurrency(original.currency)
      setOwner(original.owner)
      setColor(original.color)
      setOpeningBalanceText(String(original.openingBalance))
      setCreditLimitText(original.creditLimit !== undefined ? String(original.creditLimit) : '')
      setDueDate(original.dueDate ?? '')
    }
  }, [original])

  const parsedOpeningBalance = parseShorthandAmount(openingBalanceText)
  const canSave = !!original && !!name.trim() && parsedOpeningBalance !== null

  async function save() {
    if (!canSave || !original) return
    const parsedCreditLimit = parseShorthandAmount(creditLimitText)
    const updated: Account = {
      ...original,
      name: name.trim() || original.name,
      institution: institution.trim() || original.institution,
      masked: masked.trim(),
      type,
      currency,
      owner: owner as 'Bas' | 'Tere',
      color,
      openingBalance: parsedOpeningBalance!,
    }
    if (type === 'credit_card') {
      updated.creditLimit = parsedCreditLimit ?? original.creditLimit ?? 0
      updated.dueDate = dueDate.trim() || original.dueDate
    } else {
      delete updated.creditLimit
      delete updated.dueDate
    }
    await putAccount(updated)
    navigate('/settings')
  }

  async function handleDelete() {
    if (!original) return
    if (
      !window.confirm(
        `Delete "${original.name}"? This cannot be undone. Any transactions referencing this account will be orphaned.`,
      )
    )
      return
    await deleteAccount(original.id)
    navigate('/settings')
  }

  if (!loading && !original) {
    return (
      <Screen>
        <div className="mt-10 text-center text-[13px]" style={{ color: 'var(--text-3)' }}>
          Account not found.
        </div>
        <Link to="/settings" className="mt-4 block text-center text-[13px]" style={{ color: 'var(--accent-link)' }}>
          Back to accounts
        </Link>
      </Screen>
    )
  }

  if (!original) return null

  return (
    <AddShell title="Edit account">
      <FieldLabel>Name</FieldLabel>
      <TextInput value={name} onChange={setName} placeholder="BCA Utama, Jenius…" />

      <FieldLabel>Institution</FieldLabel>
      <TextInput value={institution} onChange={setInstitution} placeholder="BCA, Jago, GoPay…" />

      <FieldLabel>Masked number</FieldLabel>
      <TextInput value={masked} onChange={setMasked} placeholder="**** 4821" />

      <FieldLabel>Type</FieldLabel>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {TYPES.map((t) => {
          const active = t.value === type
          return (
            <button
              key={t.value}
              onClick={() => setType(t.value)}
              className="rounded-full border px-3.5 py-2.5 text-xs font-semibold"
              style={
                active
                  ? { background: 'rgba(180,76,246,.16)', borderColor: '#B44CF6', color: 'var(--text)' }
                  : { background: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-2)', fontWeight: 400 }
              }
            >
              {t.label}
            </button>
          )
        })}
      </div>

      <div className="mt-4 flex gap-3">
        <div className="flex-1">
          <FieldLabel>Currency</FieldLabel>
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
            className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] outline-none"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="flex-1">
          <FieldLabel>Color</FieldLabel>
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="mt-2.5 h-[50px] w-full rounded-[16px] border px-2 outline-none"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
          />
        </div>
      </div>

      <FieldLabel>Owner</FieldLabel>
      <OwnerToggle value={owner} onChange={setOwner} />

      <FieldLabel>Opening balance</FieldLabel>
      <input
        value={openingBalanceText}
        onChange={(e) => setOpeningBalanceText(e.target.value)}
        placeholder="0"
        className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] tnum outline-none"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
      />
      <div className="mt-1.5 text-[11px]" style={{ color: 'var(--text-3)' }}>
        {parsedOpeningBalance !== null && `${formatAmount(parsedOpeningBalance, currency)} · `}
        The starting point before any recorded transaction — the live balance shown elsewhere is derived from the
        ledger, not stored directly.
      </div>

      {type === 'credit_card' && (
        <>
          <FieldLabel>Credit limit</FieldLabel>
          <input
            value={creditLimitText}
            onChange={(e) => setCreditLimitText(e.target.value)}
            placeholder="25000000"
            className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] tnum outline-none"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
          />

          <FieldLabel>Due date</FieldLabel>
          <TextInput value={dueDate} onChange={setDueDate} placeholder="5 Aug" />
        </>
      )}

      <SaveButton label="Save changes" onClick={save} disabled={!canSave} />

      <button
        onClick={handleDelete}
        className="mt-3 flex h-14 w-full items-center justify-center rounded-full border text-[15px] font-bold"
        style={{ borderColor: '#F87171', color: 'var(--text-neg)', background: 'transparent' }}
      >
        Delete account
      </button>
    </AddShell>
  )
}
