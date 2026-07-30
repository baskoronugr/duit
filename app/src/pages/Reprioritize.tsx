import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import { Screen } from '../components/Screen'
import { useCollection } from '../data/useCollection'
import { useProfile } from '../theme/ProfileContext'
import { putGoal } from '../data/db'
import { suggestRebalance } from '../data/reprioritize'
import type { Goal } from '../data/mockData'

export function Reprioritize() {
  const navigate = useNavigate()
  const { items: goals } = useCollection<Goal>('goal')
  const { active } = useProfile()
  const other = active === 'Bas' ? 'Tere' : 'Bas'
  // 'idle' shows a live suggestion (if any); 'dismissed'/'applied' hide it for this visit so
  // Dismiss/Apply don't just re-show the same card the instant the collection reloads.
  const [resolution, setResolution] = useState<'idle' | 'dismissed' | 'applied'>('idle')
  const [appliedNote, setAppliedNote] = useState('')
  const suggestion = resolution === 'idle' ? suggestRebalance(goals) : null

  const totalWeight = goals.reduce((sum, g) => sum + g.weight, 0)

  async function handleApply() {
    if (!suggestion) return
    await putGoal({ ...suggestion.behindGoal, weight: suggestion.behindNewWeight })
    await putGoal({ ...suggestion.sourceGoal, weight: suggestion.sourceNewWeight })
    setAppliedNote(
      `${suggestion.behindGoal.name} moved to ${suggestion.behindNewWeight}% · ${suggestion.sourceGoal.name} eased to ${suggestion.sourceNewWeight}%.`,
    )
    setResolution('applied')
  }

  function handleDismiss() {
    setResolution('dismissed')
  }

  function handleAdjust() {
    if (!suggestion) return
    navigate(`/goals/${suggestion.behindGoal.id}/edit`)
  }

  return (
    <Screen>
      <div className="mb-3.5 text-center text-[11px]" style={{ color: 'var(--text-3)' }}>
        appears on Dashboard &amp; Goals when Duit suggests a rebalance
      </div>

      {resolution === 'applied' ? (
        <div
          className="rounded-[24px] border p-6 text-center"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          <div
            className="mx-auto flex h-10 w-10 items-center justify-center rounded-full"
            style={{ background: 'rgba(52,211,153,.14)', color: 'var(--text-pos)' }}
          >
            <Sparkles size={17} strokeWidth={2} />
          </div>
          <div className="mt-3 text-[13.5px] font-extrabold">Rebalance applied</div>
          <div className="mt-1 text-[11.5px]" style={{ color: 'var(--text-3)' }}>
            {appliedNote}
          </div>
        </div>
      ) : !suggestion ? (
        <div
          className="rounded-[24px] border p-6 text-center"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          <div
            className="mx-auto flex h-10 w-10 items-center justify-center rounded-full"
            style={{ background: 'var(--track)', color: 'var(--text-3)' }}
          >
            <Sparkles size={17} strokeWidth={2} />
          </div>
          <div className="mt-3 text-[13.5px] font-extrabold">No rebalance suggestion right now</div>
          <div className="mt-1 text-[11.5px]" style={{ color: 'var(--text-3)' }}>
            {resolution === 'dismissed'
              ? 'Dismissed for now — check back later.'
              : goals.length === 0
                ? 'Add a goal to start tracking pace against it.'
                : 'Every goal is on track — nothing needs shifting.'}
          </div>
        </div>
      ) : (
        <div
          className="rounded-[24px] border p-5 shadow-[0_14px_36px_rgba(124,58,237,0.15)]"
          style={{ background: 'var(--surface)', borderColor: 'rgba(180,76,246,.35)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
              style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
            >
              <Sparkles size={17} strokeWidth={2} color="#fff" />
            </div>
            <div className="flex-1">
              <div className="text-[13.5px] font-extrabold">Rebalance suggestion</div>
              <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
                {suggestion.behindGoal.name} is {suggestion.behindGoal.statusText}
              </div>
            </div>
            <div
              className="rounded-full px-2.5 py-1.5 text-[10px] font-bold"
              style={{ background: 'var(--track)', color: 'var(--text-3)' }}
            >
              PROPOSAL
            </div>
          </div>

          <div className="mt-3.5 text-[12.5px] leading-relaxed" style={{ color: 'var(--text-2)' }}>
            Shift <b style={{ color: 'var(--text)' }}>{suggestion.shiftPct}%</b> of monthly saving from{' '}
            {suggestion.sourceGoal.name} to {suggestion.behindGoal.name}. {suggestion.behindGoal.name} moves to{' '}
            <b style={{ color: 'var(--text)' }}>{suggestion.behindNewWeight}%</b> of your saving;{' '}
            {suggestion.sourceGoal.name} eases to <b style={{ color: 'var(--text)' }}>{suggestion.sourceNewWeight}%</b>.
          </div>

          <div className="mt-3.5 flex flex-col gap-2.5 rounded-[18px] p-3.5" style={{ background: 'var(--surface-2)' }}>
            {goals.map((g) => {
              if (g.id === suggestion.behindGoal.id) {
                return (
                  <WeightRow
                    key={g.id}
                    label={g.name}
                    from={g.weight}
                    to={suggestion.behindNewWeight}
                    fromColor="var(--border-strong)"
                    barColor="linear-gradient(90deg,#B44CF6,#7C3AED)"
                    arrowColor="var(--text-pos)"
                  />
                )
              }
              if (g.id === suggestion.sourceGoal.id) {
                return (
                  <WeightRow
                    key={g.id}
                    label={g.name}
                    from={g.weight}
                    to={suggestion.sourceNewWeight}
                    fromColor={g.color}
                    reduceBadge
                    arrowColor="var(--text-neg)"
                  />
                )
              }
              return <WeightRow key={g.id} label={g.name} value={g.weight} barColor={g.color} />
            })}
            <div
              className="flex justify-between pt-2.5 text-[10.5px]"
              style={{ borderTop: '1px solid var(--border)', color: 'var(--text-3)' }}
            >
              <div>weights still total</div>
              <div className="font-extrabold tnum" style={{ color: 'var(--text-pos)' }}>
                {totalWeight}%
              </div>
            </div>
          </div>

          <div className="mt-3.5 flex gap-2">
            <button
              onClick={handleDismiss}
              className="flex-1 rounded-full border text-[12.5px] font-bold"
              style={{ height: 48, background: 'var(--surface-2)', borderColor: 'var(--border-strong)', color: 'var(--text-2)' }}
            >
              Dismiss
            </button>
            <button
              onClick={handleAdjust}
              className="flex-1 rounded-full border text-[12.5px] font-bold"
              style={{ height: 48, background: 'var(--surface-2)', borderColor: 'var(--border-strong)', color: 'var(--text-2)' }}
            >
              Adjust
            </button>
            <button
              onClick={() => void handleApply()}
              className="flex-[1.2] rounded-full text-[12.5px] font-bold text-white"
              style={{ height: 48, background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
            >
              Apply
            </button>
          </div>
          <div className="mt-2.5 text-center text-[10px]" style={{ color: 'var(--text-3)' }}>
            nothing changes without your approval &middot; {other} gets a heads-up
          </div>
        </div>
      )}
    </Screen>
  )
}

function WeightRow({
  label,
  value,
  from,
  to,
  barColor,
  fromColor,
  reduceBadge,
  arrowColor,
}: {
  label: string
  value?: number
  from?: number
  to?: number
  barColor?: string
  fromColor?: string
  reduceBadge?: boolean
  arrowColor?: string
}) {
  const width = to ?? value ?? 0
  return (
    <div className="flex items-center gap-2.5 text-[11.5px]">
      <div className="w-[86px] shrink-0 truncate" style={{ color: 'var(--text-3)' }}>
        {label}
      </div>
      <div className="relative h-2 flex-1 overflow-hidden rounded-full" style={{ background: 'var(--track)' }}>
        {from !== undefined && (
          <div className="h-full rounded-full" style={{ width: `${from}%`, background: fromColor }} />
        )}
        {to !== undefined && (
          <div
            className="absolute left-0 top-0 h-full rounded-full opacity-90"
            style={{ width: `${to}%`, background: barColor }}
          />
        )}
        {from === undefined && <div className="h-full rounded-full" style={{ width: `${width}%`, background: barColor }} />}
        {reduceBadge && from !== undefined && to !== undefined && (
          <div
            className="absolute top-0 h-full rounded-full"
            style={{ left: `${to}%`, width: `${Math.max(0, from - to)}%`, background: 'rgba(248,113,113,.5)' }}
          />
        )}
      </div>
      <div className="w-[74px] shrink-0 text-right font-bold tnum">
        {from !== undefined ? (
          <>
            {from} <span style={{ color: arrowColor }}>&rarr; {to}%</span>
          </>
        ) : (
          `${value}%`
        )}
      </div>
    </div>
  )
}
