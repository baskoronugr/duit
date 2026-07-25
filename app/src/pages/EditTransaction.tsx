import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AddShell, FieldLabel, Pills, SaveButton } from '../components/AddShell'
import { Screen } from '../components/Screen'
import { parseShorthandAmount, formatAmount } from '../data/currency'
import { putTransaction, removeEntity } from '../data/db'
import { useCollection } from '../data/useCollection'
import type { Account, Transaction } from '../data/mockData'

const categories = ['Groceries', 'Dining', 'Transport', 'Utilities', 'Fun', 'Health', 'Home', 'Income', 'Transfer', 'Subscription']
const types: Transaction['type'][] = ['expense', 'income', 'transfer']

export function EditTransaction() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { items, loading } = useCollection<Transaction>('transaction')
  const { items: accounts } = useCollection<Account>('account')
  const original = useMemo(() => items.find((t) => t.id === id), [items, id])

  const [merchant, setMerchant] = useState('')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('')
  const [accountId, setAccountId] = useState('')
  const [toAccountId, setToAccountId] = useState('')
  const [date, setDate] = useState('')
  const [type, setType] = useState<Transaction['type']>('expense')
  const initialized = useRef(false)

  useEffect(() => {
    if (original && !initialized.current && accounts.length > 0) {
      initialized.current = true
      setMerchant(original.merchant)
      setAmount(String(Math.abs(original.amount)))
      setCategory(original.category)
      const matched = original.accountId
        ? accounts.find((a) => a.id === original.accountId)
        : accounts.find((a) => a.name === original.account)
      setAccountId(matched?.id ?? accounts[0].id)
      setToAccountId(original.toAccountId ?? '')
      setDate(original.date)
      setType(original.type)
    }
  }, [original, accounts])

  const parsed = parseShorthandAmount(amount)

  async function save() {
    if (!original || parsed === null || parsed <= 0) return
    const signedAmount = type === 'expense' ? -parsed : parsed
    const selectedAccount = accounts.find((a) => a.id === accountId)
    await putTransaction({
      ...original,
      merchant: merchant.trim() || original.merchant,
      category,
      account: selectedAccount?.name ?? original.account,
      accountId: selectedAccount?.id ?? original.accountId,
      ...(original.type === 'transfer' && original.toAccountId ? { toAccountId: toAccountId || original.toAccountId } : {}),
      amount: signedAmount,
      date,
      type,
    })
    navigate('/transactions')
  }

  async function handleDelete() {
    if (!original) return
    if (!window.confirm(`Delete "${original.merchant}"? This cannot be undone.`)) return
    await removeEntity('transaction', original.id)
    navigate('/transactions')
  }

  if (!loading && !original) {
    return (
      <Screen>
        <div className="mt-10 text-center text-[13px]" style={{ color: 'var(--text-3)' }}>
          Transaction not found.
        </div>
        <Link
          to="/transactions"
          className="mt-4 block text-center text-[13px]"
          style={{ color: 'var(--accent-link)' }}
        >
          Back to transactions
        </Link>
      </Screen>
    )
  }

  if (!original) return null

  return (
    <AddShell title="Edit transaction">
      <div className="mt-6 text-center">
        <div className="text-[13px]" style={{ color: 'var(--text-3)' }}>
          Amount · {original.currency}
        </div>
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="mt-1.5 w-full bg-transparent text-center text-[40px] font-extrabold tracking-[-1px] tnum outline-none"
          style={{ color: type === 'income' ? '#34D399' : 'var(--text)' }}
        />
        {parsed !== null && (
          <div className="text-[12px] tnum" style={{ color: 'var(--text-3)' }}>
            {formatAmount(type === 'expense' ? -parsed : parsed, original.currency)}
          </div>
        )}
      </div>

      <FieldLabel>Merchant / note</FieldLabel>
      <input
        value={merchant}
        onChange={(e) => setMerchant(e.target.value)}
        className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] outline-none"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
      />

      <FieldLabel>Type</FieldLabel>
      <Pills options={types} value={type} onChange={(v) => setType(v as Transaction['type'])} />

      <FieldLabel>Category</FieldLabel>
      <Pills options={category && !categories.includes(category) ? [...categories, category] : categories} value={category} onChange={setCategory} />

      <FieldLabel>Account</FieldLabel>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {accounts.map((a) => {
          const isActive = a.id === accountId
          return (
            <button
              key={a.id}
              onClick={() => setAccountId(a.id)}
              className="rounded-full border px-3.5 py-2.5 text-xs font-semibold"
              style={
                isActive
                  ? { background: 'rgba(180,76,246,.16)', borderColor: '#B44CF6', color: 'var(--text)' }
                  : { background: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-2)', fontWeight: 400 }
              }
            >
              {a.name}
            </button>
          )
        })}
      </div>

      {original.type === 'transfer' && original.toAccountId && (
        <>
          <FieldLabel>Destination account</FieldLabel>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {accounts
              .filter((a) => a.id !== accountId)
              .map((a) => {
                const isActive = a.id === toAccountId
                return (
                  <button
                    key={a.id}
                    onClick={() => setToAccountId(a.id)}
                    className="rounded-full border px-3.5 py-2.5 text-xs font-semibold"
                    style={
                      isActive
                        ? { background: 'rgba(180,76,246,.16)', borderColor: '#B44CF6', color: 'var(--text)' }
                        : { background: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-2)', fontWeight: 400 }
                    }
                  >
                    {a.name}
                  </button>
                )
              })}
          </div>
        </>
      )}

      <FieldLabel>Date</FieldLabel>
      <input
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] outline-none"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
      />

      <SaveButton label="Save changes" onClick={save} />

      <button
        onClick={handleDelete}
        className="mt-3 flex h-14 w-full items-center justify-center rounded-full border text-[15px] font-bold"
        style={{ borderColor: '#F87171', color: '#F87171', background: 'transparent' }}
      >
        Delete transaction
      </button>
    </AddShell>
  )
}
