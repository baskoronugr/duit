import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AddShell, FieldLabel, TextInput, OwnerToggle, SaveButton } from '../components/AddShell'
import { GoalBackingFields } from '../components/GoalBackingFields'
import { Screen } from '../components/Screen'
import { parseShorthandAmount, formatAmount } from '../data/currency'
import { putGoal, removeEntity } from '../data/db'
import { useCollection } from '../data/useCollection'
import type { Account, Goal } from '../data/mockData'

export function EditGoal() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { items: goals, loading } = useCollection<Goal>('goal')
  const { items: accounts } = useCollection<Account>('account')
  const original = useMemo(() => goals.find((g) => g.id === id), [goals, id])

  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [weight, setWeight] = useState(20)
  const [owner, setOwner] = useState('Bas')
  const [backing, setBacking] = useState<Goal['backing']>('manual')
  const [savedText, setSavedText] = useState('')
  const [pocketAccountId, setPocketAccountId] = useState('')
  const initialized = useRef(false)

  useEffect(() => {
    if (original && !initialized.current) {
      initialized.current = true
      setName(original.name)
      setTarget(String(original.target))
      setWeight(original.weight)
      setOwner(original.owner)
      setBacking(original.backing)
      setSavedText(String(original.saved))
      setPocketAccountId(original.pocketAccountId ?? '')
    }
  }, [original])

  // Default the pocket picker to the first pocket account (falling back to any account if
  // there's no pocket) if the user switches backing to "pocket" and no pocket account is set yet.
  useEffect(() => {
    if (!initialized.current) return
    if (backing === 'pocket' && !pocketAccountId && accounts.length > 0) {
      const firstPocket = accounts.find((a) => a.type === 'pocket')
      setPocketAccountId((firstPocket ?? accounts[0]).id)
    }
  }, [backing, pocketAccountId, accounts])

  const parsedTarget = parseShorthandAmount(target)
  const existingWeight = goals.filter((g) => g.id !== id).reduce((s, g) => s + g.weight, 0)
  const newTotal = existingWeight + weight
  const canSave = !!original && parsedTarget !== null && parsedTarget > 0

  async function save() {
    if (!canSave || !original) return
    const parsedSaved = parseShorthandAmount(savedText)
    await putGoal({
      ...original,
      name: name.trim() || original.name,
      owner: owner as 'Bas' | 'Tere',
      weight,
      target: parsedTarget!,
      saved: backing === 'manual' ? (parsedSaved ?? original.saved) : original.saved,
      backing,
      pocketAccountId: backing === 'pocket' ? pocketAccountId : undefined,
    })
    navigate('/goals')
  }

  async function handleDelete() {
    if (!original) return
    if (!window.confirm(`Delete "${original.name}"? This cannot be undone.`)) return
    await removeEntity('goal', original.id)
    navigate('/goals')
  }

  if (!loading && !original) {
    return (
      <Screen>
        <div className="mt-10 text-center text-[13px]" style={{ color: 'var(--text-3)' }}>
          Goal not found.
        </div>
        <Link to="/goals" className="mt-4 block text-center text-[13px]" style={{ color: 'var(--accent-link)' }}>
          Back to goals
        </Link>
      </Screen>
    )
  }

  if (!original) return null

  return (
    <AddShell title="Edit goal">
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
      {parsedTarget !== null && (
        <div className="mt-1.5 text-[11px] tnum" style={{ color: 'var(--text-3)' }}>
          {formatAmount(parsedTarget, original.currency)}
        </div>
      )}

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
        currency={original.currency}
      />

      <SaveButton label="Save changes" onClick={save} disabled={!canSave} />

      <button
        onClick={handleDelete}
        className="mt-3 flex h-14 w-full items-center justify-center rounded-full border text-[15px] font-bold"
        style={{ borderColor: '#F87171', color: 'var(--text-neg)', background: 'transparent' }}
      >
        Delete goal
      </button>
    </AddShell>
  )
}
