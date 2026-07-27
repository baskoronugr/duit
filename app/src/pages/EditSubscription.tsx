import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AddShell, FieldLabel, TextInput, Pills, OwnerToggle, SaveButton } from '../components/AddShell'
import { Screen } from '../components/Screen'
import { parseShorthandAmount, formatAmount, type CurrencyCode } from '../data/currency'
import { putSubscription, removeEntity } from '../data/db'
import { useCollection } from '../data/useCollection'
import type { Subscription } from '../data/mockData'

const cycles = ['Monthly', 'Quarterly', 'Yearly']
const currencies: CurrencyCode[] = ['IDR', 'USD', 'JPY', 'SGD', 'CNY']

/** Maps a Subscription.cadence value to this screen's billing-cycle picker label (I4). */
function cycleFor(cadence: Subscription['cadence']): string {
  if (cadence === 'annual') return 'Yearly'
  if (cadence === 'quarterly') return 'Quarterly'
  return 'Monthly'
}

/** Maps this screen's billing-cycle picker label to a real Subscription.cadence value (I4). */
function cadenceFor(cycle: string): Subscription['cadence'] {
  if (cycle === 'Yearly') return 'annual'
  if (cycle === 'Quarterly') return 'quarterly'
  return 'monthly'
}

/** Converts a renewsInDays offset into a yyyy-mm-dd value for a <input type="date">. */
function daysToDateValue(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
}

export function EditSubscription() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { items, loading } = useCollection<Subscription>('subscription')
  const original = useMemo(() => items.find((s) => s.id === id), [items, id])

  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState<CurrencyCode>('IDR')
  const [cycle, setCycle] = useState('Monthly')
  const [nextDate, setNextDate] = useState('')
  const [owner, setOwner] = useState('Bas')
  const initialized = useRef(false)

  useEffect(() => {
    if (original && !initialized.current) {
      initialized.current = true
      setName(original.name)
      setAmount(String(original.amount))
      setCurrency(original.currency)
      setCycle(cycleFor(original.cadence))
      setNextDate(daysToDateValue(original.renewsInDays))
      setOwner(original.owner)
    }
  }, [original])

  const parsed = parseShorthandAmount(amount)
  const canSave = !!original && !!name.trim() && parsed !== null && parsed > 0

  async function save() {
    if (!canSave || !original) return
    const trimmedName = name.trim() || original.name
    const renewsInDays = nextDate
      ? Math.max(0, Math.round((new Date(nextDate).getTime() - Date.now()) / 86_400_000))
      : original.renewsInDays
    const cadence = cadenceFor(cycle)
    await putSubscription({
      ...original,
      name: trimmedName,
      initial: trimmedName[0].toUpperCase(),
      amount: parsed!,
      currency,
      renewsInDays,
      owner: owner as 'Bas' | 'Tere',
      cadence,
    })
    navigate('/subscriptions')
  }

  async function handleDelete() {
    if (!original) return
    if (!window.confirm(`Delete "${original.name}"? This cannot be undone.`)) return
    await removeEntity('subscription', original.id)
    navigate('/subscriptions')
  }

  if (!loading && !original) {
    return (
      <Screen>
        <div className="mt-10 text-center text-[13px]" style={{ color: 'var(--text-3)' }}>
          Subscription not found.
        </div>
        <Link
          to="/subscriptions"
          className="mt-4 block text-center text-[13px]"
          style={{ color: 'var(--accent-link)' }}
        >
          Back to subscriptions
        </Link>
      </Screen>
    )
  }

  if (!original) return null

  return (
    <AddShell title="Edit subscription">
      <FieldLabel>Name</FieldLabel>
      <TextInput value={name} onChange={setName} placeholder="Netflix, Spotify, iCloud…" />

      <FieldLabel>Amount</FieldLabel>
      <div className="mt-2.5 flex gap-2">
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="186000 or 2.99"
          className="flex-1 rounded-[16px] border px-4 py-3.5 text-[14px] tnum outline-none"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
        />
        <select
          value={currency}
          onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
          className="rounded-[16px] border px-3 text-[13px] font-bold outline-none"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
        >
          {currencies.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      {parsed !== null && (
        <div className="mt-1.5 text-[11px] tnum" style={{ color: 'var(--text-3)' }}>
          {formatAmount(parsed, currency)} every {cycle.toLowerCase().replace('ly', '')}
        </div>
      )}

      <FieldLabel>Billing cycle</FieldLabel>
      <Pills options={cycles} value={cycle} onChange={setCycle} />

      <FieldLabel>Next renewal</FieldLabel>
      <input
        type="date"
        value={nextDate}
        onChange={(e) => setNextDate(e.target.value)}
        className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] outline-none"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
      />

      <FieldLabel>Owner</FieldLabel>
      <OwnerToggle value={owner} onChange={setOwner} />

      <SaveButton label="Save changes" onClick={save} disabled={!canSave} />

      <button
        onClick={handleDelete}
        className="mt-3 flex h-14 w-full items-center justify-center rounded-full border text-[15px] font-bold"
        style={{ borderColor: '#F87171', color: 'var(--text-neg)', background: 'transparent' }}
      >
        Delete subscription
      </button>
    </AddShell>
  )
}
