import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AddShell, FieldLabel, TextInput, OwnerToggle, SaveButton } from '../../components/AddShell'
import { GoalBackingFields } from '../../components/GoalBackingFields'
import { parseShorthandAmount, formatAmount } from '../../data/currency'
import { putGoal, newId } from '../../data/db'
import { useCollection } from '../../data/useCollection'
import type { Account, Goal } from '../../data/mockData'

export function AddGoal() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [targetDate, setTargetDate] = useState('')
  const [weight, setWeight] = useState(20)
  const [owner, setOwner] = useState('Bas')
  const [backing, setBacking] = useState<Goal['backing']>('manual')
  const [savedText, setSavedText] = useState('')
  const [pocketAccountId, setPocketAccountId] = useState('')

  const parsed = parseShorthandAmount(target)
  const { items: goals } = useCollection<Goal>('goal')
  const { items: accounts } = useCollection<Account>('account')
  const existingWeight = goals.reduce((s, g) => s + g.weight, 0)
  const newTotal = existingWeight + weight

  // Default the pocket picker to the first pocket account once accounts load (falling back to
  // any account if there's no pocket), so the picker never sits unselected when the user
  // switches backing to "pocket".
  useEffect(() => {
    if (backing === 'pocket' && !pocketAccountId && accounts.length > 0) {
      const firstPocket = accounts.find((a) => a.type === 'pocket')
      setPocketAccountId((firstPocket ?? accounts[0]).id)
    }
  }, [backing, pocketAccountId, accounts])

  async function save() {
    if (!name.trim() || parsed === null || parsed <= 0) return
    const parsedSaved = parseShorthandAmount(savedText)
    await putGoal({
      id: newId('goal'),
      name: name.trim(),
      owner: owner as 'Bas' | 'Tere',
      weight,
      target: parsed,
      saved: backing === 'manual' ? (parsedSaved ?? 0) : 0,
      currency: 'IDR',
      status: 'on-track',
      statusText: targetDate ? `target ${targetDate}` : 'just started',
      color: '#34D399',
      backing,
      ...(backing === 'pocket' ? { pocketAccountId } : {}),
    })
    navigate('/goals')
  }

  return (
    <AddShell title="New goal">
      <FieldLabel>Goal name</FieldLabel>
      <TextInput value={name} onChange={setName} placeholder="Trip to Japan, House DP…" />

      <FieldLabel>Target amount</FieldLabel>
      <input
        value={target}
        onChange={(e) => setTarget(e.target.value)}
        placeholder="50m"
        className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] tnum outline-none"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
      />
      {parsed !== null && (
        <div className="mt-1.5 text-[11px] tnum" style={{ color: 'var(--text-3)' }}>
          {formatAmount(parsed, 'IDR')}
        </div>
      )}

      <FieldLabel>Target date (optional)</FieldLabel>
      <input
        type="date"
        value={targetDate}
        onChange={(e) => setTargetDate(e.target.value)}
        className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] outline-none"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
      />

      <FieldLabel>Priority weight — {weight}%</FieldLabel>
      <input
        type="range"
        min={0}
        max={100}
        value={weight}
        onChange={(e) => setWeight(Number(e.target.value))}
        className="mt-3 w-full accent-[#7C3AED]"
      />
      <div
        className="mt-2 rounded-[14px] p-3 text-[11.5px]"
        style={{
          background: 'var(--surface-2)',
          color: newTotal === 100 ? 'var(--text-pos)' : '#F59E0B',
        }}
      >
        Goal weights would total <b className="tnum">{newTotal}%</b>{' '}
        {newTotal === 100 ? '— balanced' : `— rebalance others to reach 100%`}
      </div>

      <FieldLabel>Owner</FieldLabel>
      <OwnerToggle value={owner} onChange={setOwner} />

      <GoalBackingFields
        backing={backing}
        onBackingChange={setBacking}
        savedText={savedText}
        onSavedTextChange={setSavedText}
        pocketAccountId={pocketAccountId}
        onPocketAccountChange={setPocketAccountId}
        accounts={accounts}
        currency="IDR"
      />

      <SaveButton label="Create goal" onClick={save} />
    </AddShell>
  )
}
