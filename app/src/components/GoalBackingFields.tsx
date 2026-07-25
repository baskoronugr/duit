import { FieldLabel, Pills } from './AddShell'
import { parseShorthandAmount, formatAmount } from '../data/currency'
import type { Account, Goal } from '../data/mockData'
import type { CurrencyCode } from '../data/currency'

const BACKING_OPTIONS: Goal['backing'][] = ['manual', 'pocket', 'portfolio']
const BACKING_LABELS: Record<Goal['backing'], string> = {
  manual: 'Manual',
  pocket: 'Pocket',
  portfolio: 'Portfolio',
}

/**
 * Shared backing picker used by both AddGoal and EditGoal: a segmented control for
 * manual/pocket/portfolio, plus the field that backing choice implies —
 * an editable saved-amount input for manual, an account picker for pocket, and a
 * note for portfolio (saved is a computed weighted share, no extra field needed).
 */
export function GoalBackingFields({
  backing,
  onBackingChange,
  savedText,
  onSavedTextChange,
  pocketAccountId,
  onPocketAccountChange,
  accounts,
  currency,
}: {
  backing: Goal['backing']
  onBackingChange: (b: Goal['backing']) => void
  savedText: string
  onSavedTextChange: (v: string) => void
  pocketAccountId: string
  onPocketAccountChange: (id: string) => void
  accounts: Account[]
  currency: CurrencyCode
}) {
  const parsedSaved = parseShorthandAmount(savedText)
  // Pocket accounts first (the common case), but every account remains pickable.
  const orderedAccounts = [...accounts].sort((a, b) => Number(b.type === 'pocket') - Number(a.type === 'pocket'))

  return (
    <>
      <FieldLabel>Backing</FieldLabel>
      <Pills
        options={BACKING_OPTIONS.map((b) => BACKING_LABELS[b])}
        value={BACKING_LABELS[backing]}
        onChange={(label) => {
          const match = BACKING_OPTIONS.find((b) => BACKING_LABELS[b] === label)
          if (match) onBackingChange(match)
        }}
      />

      {backing === 'manual' && (
        <>
          <FieldLabel>Saved so far</FieldLabel>
          <input
            value={savedText}
            onChange={(e) => onSavedTextChange(e.target.value)}
            placeholder="0"
            className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] tnum outline-none"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
          />
          {parsedSaved !== null && (
            <div className="mt-1.5 text-[11px] tnum" style={{ color: 'var(--text-3)' }}>
              {formatAmount(parsedSaved, currency)}
            </div>
          )}
        </>
      )}

      {backing === 'pocket' && (
        <>
          <FieldLabel>Pocket account</FieldLabel>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {orderedAccounts.map((a) => {
              const isActive = a.id === pocketAccountId
              return (
                <button
                  key={a.id}
                  onClick={() => onPocketAccountChange(a.id)}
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

      {backing === 'portfolio' && (
        <div
          className="mt-2.5 rounded-[14px] p-3 text-[11.5px]"
          style={{ background: 'var(--surface-2)', color: 'var(--text-3)' }}
        >
          Saved amount is computed as a weighted share of your portfolio value — no manual entry needed.
        </div>
      )}
    </>
  )
}
