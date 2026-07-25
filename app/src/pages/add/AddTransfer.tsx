import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowDown } from 'lucide-react'
import { AddShell, FieldLabel, SaveButton } from '../../components/AddShell'
import { parseShorthandAmount, formatAmount } from '../../data/currency'
import { putTransaction, newId } from '../../data/db'
import { useCollection } from '../../data/useCollection'
import { useProfile } from '../../theme/ProfileContext'
import type { Account } from '../../data/mockData'

export function AddTransfer() {
  const navigate = useNavigate()
  const { active } = useProfile()
  const { items: accounts } = useCollection<Account>('account')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [amount, setAmount] = useState('3m')
  const parsed = parseShorthandAmount(amount)

  useEffect(() => {
    if (accounts.length === 0) return
    if (!from || !accounts.some((a) => a.id === from)) setFrom(accounts[0].id)
    if (!to || !accounts.some((a) => a.id === to)) {
      const fallback = accounts.find((a) => a.id !== accounts[0].id) ?? accounts[0]
      setTo(fallback.id)
    }
  }, [accounts, from, to])

  async function save() {
    if (parsed === null || parsed <= 0 || from === to) return
    const fromAccount = accounts.find((a) => a.id === from)
    const toAccount = accounts.find((a) => a.id === to)
    if (!fromAccount || !toAccount) return
    await putTransaction({
      id: newId('txn'),
      merchant: `To ${toAccount.name}`,
      category: 'Transfer',
      categoryColor: '#A78BFA',
      account: fromAccount.name,
      accountId: fromAccount.id,
      toAccountId: toAccount.id,
      amount: parsed,
      currency: 'IDR',
      date: new Date().toISOString().slice(0, 10),
      owner: active,
      source: 'manual',
      type: 'transfer',
    })
    navigate('/transactions')
  }

  return (
    <AddShell title="Transfer">
      <div className="mt-6 text-center">
        <div className="text-[13px]" style={{ color: 'var(--text-3)' }}>
          Amount · IDR
        </div>
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="mt-1.5 w-full bg-transparent text-center text-[40px] font-extrabold tracking-[-1px] tnum outline-none"
          style={{ color: 'var(--text)' }}
        />
        {parsed !== null && (
          <div className="text-[12px] tnum" style={{ color: 'var(--text-3)' }}>
            {formatAmount(parsed, 'IDR')}
          </div>
        )}
      </div>

      <FieldLabel>From</FieldLabel>
      <Selector value={from} onChange={setFrom} options={accounts.filter((a) => a.id !== to)} />

      <div className="my-2 flex justify-center">
        <div
          className="flex h-9 w-9 items-center justify-center rounded-full border"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--accent-link)' }}
        >
          <ArrowDown size={18} strokeWidth={2} />
        </div>
      </div>

      <FieldLabel>To</FieldLabel>
      <Selector value={to} onChange={setTo} options={accounts.filter((a) => a.id !== from)} />

      <div className="mt-4 rounded-[14px] p-3 text-[11.5px]" style={{ background: 'var(--surface-2)', color: 'var(--text-3)' }}>
        Transfers move money between your own accounts — they never count as spending.
      </div>

      <SaveButton label="Transfer money" onClick={save} />
    </AddShell>
  )
}

function Selector({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: Account[] }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] font-semibold outline-none"
      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
    >
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  )
}
