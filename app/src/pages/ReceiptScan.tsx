import { useState, useRef, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Trash2, AlertTriangle, Camera, Upload, ChevronDown, Check } from 'lucide-react'
import { Screen, Surface } from '../components/Screen'
import { parseShorthandAmount, formatAmount } from '../data/currency'
import { putTransaction, newId } from '../data/db'
import { useCollection } from '../data/useCollection'
import { useProfile } from '../theme/ProfileContext'
import type { Account } from '../data/mockData'

type Stage = 'capture' | 'review'

const categoriesList = ['Groceries', 'Dining', 'Transport', 'Utilities', 'Fun', 'Health', 'Home']

const CAT_COLOR: Record<string, string> = {
  Groceries: '#2DD4BF',
  Dining: '#60A5FA',
  Transport: '#F472B6',
  Utilities: '#FB923C',
  Fun: '#A78BFA',
  Health: '#F87171',
  Home: '#F6CE45',
}

/** Formats "now" the same way the (currently manual) date field displays, e.g. "26 Jul 2026 · 21:47". */
function formatReceiptDate(d: Date): string {
  const day = d.getDate()
  const month = d.toLocaleDateString('en-GB', { month: 'short' })
  const year = d.getFullYear()
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${day} ${month} ${year} · ${hh}:${mm}`
}

export function ReceiptScan() {
  const navigate = useNavigate()
  const { active } = useProfile()
  const other = active === 'Bas' ? 'Tere' : 'Bas'
  const { items: accounts } = useCollection<Account>('account')
  const fileRef = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<Stage>('capture')
  const [image, setImage] = useState<string | null>(null)

  // There is no OCR wired up yet (blocked on a Gemini/vision API key) — these start blank/neutral
  // and the person filing the receipt fills them in themselves.
  const [merchant, setMerchant] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(() => formatReceiptDate(new Date()))
  const [category, setCategory] = useState(categoriesList[0])
  const [accountId, setAccountId] = useState('')

  useEffect(() => {
    if (!accountId && accounts.length > 0) setAccountId(accounts[0].id)
  }, [accounts, accountId])

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (f) setImage(URL.createObjectURL(f))
    setStage('review')
  }

  function discard() {
    setImage(null)
    setMerchant('')
    setAmount('')
    setDate(formatReceiptDate(new Date()))
    setCategory(categoriesList[0])
    setStage('capture')
  }

  const parsedAmount = parseShorthandAmount(amount)
  const canSave = merchant.trim() !== '' && parsedAmount !== null && parsedAmount > 0

  if (stage === 'capture') {
    return (
      <Screen>
        <div className="flex items-center justify-between">
          <Link to="/add">
            <IconBtn>
              <ArrowLeft size={18} strokeWidth={2} />
            </IconBtn>
          </Link>
          <div className="text-[15px] font-extrabold">Scan receipt</div>
          <div className="w-11" />
        </div>

        <div className="mt-8 text-center">
          <div
            className="mx-auto flex h-20 w-20 items-center justify-center rounded-full"
            style={{ background: 'rgba(180,76,246,.16)', color: 'var(--accent-link)' }}
          >
            <Camera size={34} strokeWidth={1.6} />
          </div>
          <div className="mt-4 text-[17px] font-bold">Capture a receipt</div>
          <div className="mx-auto mt-1.5 max-w-[280px] text-[12.5px]" style={{ color: 'var(--text-3)' }}>
            Take a live photo or upload one, then fill in the amount, merchant and category yourself.
          </div>
        </div>

        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
        <input id="upload-input" type="file" accept="image/*" className="hidden" onChange={onFile} />

        <div className="mt-8 flex flex-col gap-3">
          <button
            onClick={() => fileRef.current?.click()}
            className="flex h-14 items-center justify-center gap-2.5 rounded-full text-[14px] font-bold text-white shadow-[0_10px_26px_rgba(124,58,237,0.4)]"
            style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
          >
            <Camera size={19} strokeWidth={2} /> Take live photo
          </button>
          <button
            onClick={() => document.getElementById('upload-input')?.click()}
            className="flex h-14 items-center justify-center gap-2.5 rounded-full border text-[14px] font-bold"
            style={{ background: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text)' }}
          >
            <Upload size={18} strokeWidth={2} /> Upload from gallery
          </button>
        </div>
        <div className="mt-4 text-center text-[10.5px]" style={{ color: 'var(--text-3)' }}>
          the photo stays on this device — nothing is uploaded automatically
        </div>
      </Screen>
    )
  }

  return (
    <Screen>
      <div className="flex items-center justify-between">
        <button onClick={() => setStage('capture')}>
          <IconBtn>
            <ArrowLeft size={18} strokeWidth={2} />
          </IconBtn>
        </button>
        <div className="text-[15px] font-extrabold">Review scan</div>
        <button onClick={discard}>
          <IconBtn>
            <Trash2 size={17} strokeWidth={1.8} />
          </IconBtn>
        </button>
      </div>

      <div
        className="relative mt-4 overflow-hidden rounded-[24px] border"
        style={{ borderColor: 'var(--border)' }}
      >
        {image ? (
          <img src={image} alt="receipt" className="h-[150px] w-full object-cover" />
        ) : (
          <div
            className="flex h-[150px] items-center justify-center"
            style={{ background: 'var(--surface-2)', color: 'var(--text-3)' }}
          >
            <span className="text-[10.5px]">receipt photo</span>
          </div>
        )}
      </div>

      <div className="mt-3 text-[11px]" style={{ color: 'var(--text-3)' }}>
        Tap any value to edit it directly.
      </div>

      <Surface className="mt-2 !px-[18px] !py-1.5">
        <TextField
          label="Merchant"
          value={merchant}
          onChange={setMerchant}
          placeholder="Add merchant"
          confidence={merchant.trim() ? 'high' : 'low'}
        />
        <AmountField
          label="Total"
          value={amount}
          onChange={setAmount}
          display={parsedAmount !== null ? formatAmount(parsedAmount, 'IDR') : amount}
          confidence={parsedAmount !== null && parsedAmount > 0 ? 'high' : 'low'}
        />
        <TextField label="Date" value={date} onChange={setDate} confidence="high" />
        <SelectField label="Category" value={category} onChange={setCategory} options={categoriesList} confidence="high" pill />
        <AccountSelectField label="Account" value={accountId} onChange={setAccountId} accounts={accounts} />
      </Surface>

      {!canSave && (
        <div
          className="mt-3 flex items-center gap-2.5 rounded-[18px] border px-4 py-3"
          style={{ background: 'var(--surface)', borderColor: 'rgba(245,158,11,.3)' }}
        >
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
            style={{ background: 'rgba(245,158,11,.14)', color: '#F59E0B' }}
          >
            <AlertTriangle size={15} strokeWidth={2} />
          </div>
          <div className="text-[11.5px] leading-relaxed" style={{ color: 'var(--text-2)' }}>
            Add a merchant and an amount above before saving.
          </div>
        </div>
      )}

      <button
        disabled={!canSave}
        onClick={async () => {
          if (!canSave || parsedAmount === null) return
          const selectedAccount = accounts.find((a) => a.id === accountId)
          await putTransaction({
            id: newId('txn'),
            merchant,
            category,
            categoryColor: CAT_COLOR[category] ?? '#8E8E99',
            account: selectedAccount?.name ?? '',
            accountId: selectedAccount?.id ?? '',
            amount: -Math.abs(parsedAmount),
            currency: 'IDR',
            date: new Date().toISOString().slice(0, 10),
            owner: active,
            source: 'screenshot',
            type: 'expense',
          })
          navigate('/transactions')
        }}
        className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-full text-[14px] font-bold text-white shadow-[0_10px_26px_rgba(124,58,237,0.4)] disabled:opacity-40"
        style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
      >
        <Check size={18} strokeWidth={2.4} /> Looks right — save
      </button>
      <div className="mt-2.5 text-center text-[10.5px]" style={{ color: 'var(--text-3)' }}>
        saves to your expenses &amp; syncs to {other}
      </div>
    </Screen>
  )
}

function IconBtn({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="flex h-11 w-11 items-center justify-center rounded-full border"
      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
    >
      {children}
    </div>
  )
}

function Dot({ confidence }: { confidence: 'high' | 'low' }) {
  return <div className="h-2 w-2 shrink-0 rounded-full" style={{ background: confidence === 'high' ? '#34D399' : '#F59E0B' }} />
}

function TextField({
  label,
  value,
  onChange,
  confidence,
  placeholder,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  confidence: 'high' | 'low'
  placeholder?: string
}) {
  return (
    <label className="flex items-center justify-between gap-3 py-3" style={{ borderBottom: '1px solid var(--border)' }}>
      <span className="text-[11.5px]" style={{ color: 'var(--text-3)' }}>
        {label}
      </span>
      <span className="flex items-center gap-2">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-[190px] rounded-lg bg-transparent px-2 py-1 text-right text-[13.5px] font-bold outline-none focus:bg-[var(--surface-2)]"
          style={{ color: 'var(--text)' }}
        />
        <Dot confidence={confidence} />
      </span>
    </label>
  )
}

function AmountField({
  label,
  value,
  onChange,
  display,
  confidence,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  display: string
  confidence: 'high' | 'low'
}) {
  const [editing, setEditing] = useState(false)
  return (
    <div className="flex items-center justify-between gap-3 py-3" style={{ borderBottom: '1px solid var(--border)' }}>
      <span className="text-[11.5px]" style={{ color: 'var(--text-3)' }}>
        {label}
      </span>
      <span className="flex items-center gap-2">
        {editing ? (
          <input
            autoFocus
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => setEditing(false)}
            className="w-[130px] rounded-lg px-2 py-1 text-right text-[16px] font-extrabold tnum outline-none"
            style={{ color: 'var(--text)', background: 'var(--surface-2)' }}
          />
        ) : (
          <button onClick={() => setEditing(true)} className="rounded-lg px-2 py-1 text-[16px] font-extrabold tnum" style={{ color: 'var(--text)' }}>
            {display}
          </button>
        )}
        <Dot confidence={confidence} />
      </span>
    </div>
  )
}

function AccountSelectField({
  label,
  value,
  onChange,
  accounts,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  accounts: Account[]
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <span className="text-[11.5px]" style={{ color: 'var(--text-3)' }}>
        {label}
      </span>
      <span className="flex items-center gap-2">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="appearance-none rounded-full px-3 py-1.5 text-[12.5px] font-bold outline-none"
          style={{ background: 'var(--surface-2)', color: 'var(--text)' }}
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <ChevronDown size={14} strokeWidth={2} style={{ color: 'var(--text-3)' }} />
      </span>
    </div>
  )
}

function SelectField({
  label,
  value,
  onChange,
  options,
  confidence,
  pill,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: string[]
  confidence: 'high' | 'low'
  pill?: boolean
}) {
  const pillColor = pill ? (CAT_COLOR[value] ?? '#8E8E99') : undefined
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <span className="text-[11.5px]" style={{ color: 'var(--text-3)' }}>
        {label}
      </span>
      <span className="flex items-center gap-2">
        <div className="relative">
          <select
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="appearance-none rounded-full px-3 py-1.5 text-[12.5px] font-bold outline-none"
            style={
              pillColor
                ? { background: `${pillColor}24`, color: pillColor }
                : { background: 'var(--surface-2)', color: 'var(--text)' }
            }
          >
            {options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
        <Dot confidence={confidence} />
      </span>
    </div>
  )
}
