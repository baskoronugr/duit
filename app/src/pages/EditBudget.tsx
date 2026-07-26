import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AddShell, FieldLabel, TextInput, Pills, SaveButton } from '../components/AddShell'
import { Screen } from '../components/Screen'
import { parseShorthandAmount, formatAmount } from '../data/currency'
import { putBudget, removeEntity } from '../data/db'
import { useCollection } from '../data/useCollection'
import type { BudgetCategory } from '../data/mockData'
import { CATEGORIES, categoryByName } from '../data/categories'

const suggestedCategories = [...CATEGORIES.map((c) => c.name), 'Custom…']

export function EditBudget() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { items: budgetCategories, loading } = useCollection<BudgetCategory>('budget')
  const original = useMemo(() => budgetCategories.find((c) => c.id === id), [budgetCategories, id])

  const [category, setCategory] = useState(CATEGORIES[0].name)
  const [custom, setCustom] = useState('')
  const [amount, setAmount] = useState('')
  const [weight, setWeight] = useState(10)
  const initialized = useRef(false)

  useEffect(() => {
    if (original && !initialized.current) {
      initialized.current = true
      if (suggestedCategories.includes(original.name)) {
        setCategory(original.name)
      } else {
        setCategory('Custom…')
        setCustom(original.name)
      }
      setAmount(String(original.budget))
      setWeight(original.weight)
    }
  }, [original])

  const parsed = parseShorthandAmount(amount)
  const existingWeight = budgetCategories.filter((c) => c.id !== id).reduce((s, c) => s + c.weight, 0)
  const newTotal = existingWeight + weight
  const resolvedName = category === 'Custom…' ? custom.trim() : category
  const canSave = !!original && !!resolvedName && parsed !== null && parsed > 0

  async function save() {
    if (!canSave || !original) return
    const preset = categoryByName(resolvedName)
    await putBudget({
      ...original,
      name: resolvedName,
      icon: preset?.icon ?? original.icon,
      color: preset?.color ?? original.color,
      weight,
      budget: parsed!,
    })
    navigate('/budgets')
  }

  async function handleDelete() {
    if (!original) return
    if (!window.confirm(`Delete "${original.name}"? This cannot be undone.`)) return
    await removeEntity('budget', original.id)
    navigate('/budgets')
  }

  if (!loading && !original) {
    return (
      <Screen>
        <div className="mt-10 text-center text-[13px]" style={{ color: 'var(--text-3)' }}>
          Budget category not found.
        </div>
        <Link to="/budgets" className="mt-4 block text-center text-[13px]" style={{ color: 'var(--accent-link)' }}>
          Back to budgets
        </Link>
      </Screen>
    )
  }

  if (!original) return null

  return (
    <AddShell title="Edit budget">
      <FieldLabel>Category</FieldLabel>
      <Pills options={suggestedCategories} value={category} onChange={setCategory} />
      {category === 'Custom…' && <TextInput value={custom} onChange={setCustom} placeholder="Category name" />}

      <FieldLabel>Monthly amount</FieldLabel>
      <input
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        placeholder="2.5m"
        className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] tnum outline-none"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
      />
      {parsed !== null && (
        <div className="mt-1.5 text-[11px] tnum" style={{ color: 'var(--text-3)' }}>
          {formatAmount(parsed, 'IDR')} / month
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
        style={{ background: 'var(--surface-2)', color: newTotal === 100 ? 'var(--text-pos)' : '#F59E0B' }}
      >
        Category weights would total <b className="tnum">{newTotal}%</b>{' '}
        {newTotal === 100 ? '— balanced' : '— adjust others to reach 100%'}
      </div>

      <SaveButton label="Save changes" onClick={save} disabled={!canSave} />

      <button
        onClick={handleDelete}
        className="mt-3 flex h-14 w-full items-center justify-center rounded-full border text-[15px] font-bold"
        style={{ borderColor: '#F87171', color: 'var(--text-neg)', background: 'transparent' }}
      >
        Delete budget
      </button>
    </AddShell>
  )
}
