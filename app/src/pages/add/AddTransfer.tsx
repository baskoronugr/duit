import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowDown } from 'lucide-react'
import { AddShell, FieldLabel, SaveButton } from '../../components/AddShell'
import { parseShorthandAmount, formatAmount } from '../../data/currency'
import { putTransaction, newId } from '../../data/db'
import { useCollection } from '../../data/useCollection'
import { useProfile } from '../../theme/ProfileContext'
import type { Account } from '../../data/mockData'
import { transferToOptions, canTransfer } from '../../data/transfers'

/**
 * A transfer only ever moves money between two accounts of the same currency. `txnDelta`
 * (aggregates.ts) applies a transfer's raw amount to both legs' balances without converting —
 * it assumes the transaction's currency equals both accounts' currency. Letting the "to" picker
 * offer a different-currency account would silently corrupt that account's balance by the FX
 * multiple (see aggregates.ts `accountBalance` doc and household.ts `primaryAccountFor`). So the
 * "to" list is constrained to the "from" account's currency, and the transaction is recorded in
 * that same currency rather than a hardcoded 'IDR'.
 */
export function AddTransfer() {
  const navigate = useNavigate()
  const { active } = useProfile()
  const { items: accounts } = useCollection<Account>('account')
  // Deep link from Accounts' "Pay bill" — a card payment is just a transfer into the card
  // account, so we preset the "to" side and pick a same-currency "from" account for it.
  const [searchParams] = useSearchParams()
  const presetToId = searchParams.get('to') ?? ''
  const [from, setFrom] = useState('')
  const [to, setTo] = useState(presetToId)
  const [amount, setAmount] = useState('3m')
  const parsed = parseShorthandAmount(amount)

  const fromAccount = accounts.find((a) => a.id === from)
  const toOptions = transferToOptions(accounts, fromAccount)

  useEffect(() => {
    if (accounts.length === 0 || from) return
    const presetTarget = presetToId ? accounts.find((a) => a.id === presetToId) : undefined
    const matchForPreset = presetTarget
      ? accounts.find((a) => a.currency === presetTarget.currency && a.id !== presetTarget.id)
      : undefined
    setFrom((matchForPreset ?? accounts[0]).id)
  }, [accounts, from, presetToId])

  useEffect(() => {
    if (!fromAccount) return
    const sameCurrency = transferToOptions(accounts, fromAccount)
    if (!to || !sameCurrency.some((a) => a.id === to)) {
      setTo(sameCurrency[0]?.id ?? '')
    }
  }, [accounts, fromAccount, to])

  const toAccount = accounts.find((a) => a.id === to)
  const canSave = parsed !== null && parsed > 0 && canTransfer(fromAccount, toAccount)

  async function save() {
    if (!canSave || !fromAccount || !toAccount) return
    await putTransaction({
      id: newId('txn'),
      merchant: `To ${toAccount.name}`,
      category: 'Transfer',
      categoryColor: '#A78BFA',
      account: fromAccount.name,
      accountId: fromAccount.id,
      toAccountId: toAccount.id,
      amount: parsed!,
      currency: fromAccount.currency,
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
          Amount · {fromAccount?.currency ?? ''}
        </div>
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="mt-1.5 w-full bg-transparent text-center text-[40px] font-extrabold tracking-[-1px] tnum outline-none"
          style={{ color: 'var(--text)' }}
        />
        {parsed !== null && fromAccount && (
          <div className="text-[12px] tnum" style={{ color: 'var(--text-3)' }}>
            {formatAmount(parsed, fromAccount.currency)}
          </div>
        )}
      </div>

      <FieldLabel>From</FieldLabel>
      <Selector value={from} onChange={setFrom} options={accounts} />

      <div className="my-2 flex justify-center">
        <div
          className="flex h-9 w-9 items-center justify-center rounded-full border"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--accent-link)' }}
        >
          <ArrowDown size={18} strokeWidth={2} />
        </div>
      </div>

      <FieldLabel>To</FieldLabel>
      <Selector value={to} onChange={setTo} options={toOptions} />

      <div className="mt-4 rounded-[14px] p-3 text-[11.5px]" style={{ background: 'var(--surface-2)', color: 'var(--text-3)' }}>
        {toOptions.length === 0
          ? `No other ${fromAccount?.currency ?? ''} account to transfer to — add one first.`
          : `Only ${fromAccount?.currency ?? ''} accounts are shown here: a transfer can't cross currencies without silently corrupting a balance.`}
        {' '}Transfers move money between your own accounts — they never count as spending.
      </div>

      <SaveButton label="Transfer money" onClick={save} disabled={!canSave} />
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
