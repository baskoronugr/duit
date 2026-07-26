import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Sparkles, X, Mic, ArrowUp } from 'lucide-react'
import { Screen } from '../components/Screen'
import { useCollection } from '../data/useCollection'
import { liveInputs } from '../data/aggregates'
import { spendingBuckets, categoryDeepDive, categoryBreakdownForRange } from '../data/analysis'
import { formatAmount } from '../data/currency'
import type { Transaction } from '../data/mockData'

interface Message {
  role: 'user' | 'assistant'
  text: string
}

const initialMessages: Message[] = [{ role: 'user', text: 'Berapa spending makan di luar bulan ini vs bulan lalu?' }]

const suggestions = ['Show those brunches', 'Tighten Dining budget', 'Compare vs Tere']

export function AssistantChat() {
  const [messages, setMessages] = useState<Message[]>(initialMessages)
  const [input, setInput] = useState('')
  const { items: txns } = useCollection<Transaction>('transaction')
  const { fx } = liveInputs()

  function send(text: string) {
    if (!text.trim()) return
    setMessages((m) => [...m, { role: 'user', text }])
    setInput('')
  }

  // The natural-language Q&A engine behind "Ask Duit" is blocked on an AI API key — there is no
  // live query path yet. The one example exchange below is real, though: it's the actual Dining
  // category this month vs last month, computed from the same aggregation layer the rest of the
  // app uses (`analysis.ts`), not a canned number.
  const buckets = spendingBuckets(txns, fx, 'monthly', 2)
  const activeIndex = buckets.length - 1
  const dive = categoryDeepDive(txns, fx, 'Dining', buckets, activeIndex)
  const prevBucket = buckets[activeIndex - 1]
  const prevAmount = prevBucket
    ? (categoryBreakdownForRange(txns, fx, prevBucket.startISO, prevBucket.endISO).find((c) => c.name === 'Dining')?.amount ?? 0)
    : 0

  return (
    <Screen>
      <div className="flex h-[calc(100vh-140px)] flex-col">
        <div className="flex items-center gap-3">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
            style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
          >
            <Sparkles size={19} strokeWidth={2} color="#fff" />
          </div>
          <div className="flex-1">
            <div className="text-[15px] font-extrabold">Ask Duit</div>
            <div className="text-[10.5px]" style={{ color: 'var(--text-pos)' }}>
              ● sees your live numbers
            </div>
          </div>
          <Link to="/">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-full border"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
            >
              <X size={17} strokeWidth={2} />
            </div>
          </Link>
        </div>

        <div className="mt-[18px] flex flex-1 flex-col gap-3.5 overflow-y-auto">
          {messages.length === 1 && (
            <div className="self-center text-[10px]" style={{ color: 'var(--text-3)' }}>
              example question · the answer below is your real data
            </div>
          )}
          {messages.map((m, i) =>
            m.role === 'user' ? (
              <div
                key={i}
                className="max-w-[82%] self-end rounded-[20px] rounded-br-[6px] px-4 py-3 text-[13px] leading-relaxed text-white"
                style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
              >
                {m.text}
              </div>
            ) : (
              <AssistantBubble key={i} text={m.text} />
            ),
          )}

          {messages.length === 1 && (
            <AssistantDiningInsight
              currentAmount={dive.amount}
              previousAmount={prevAmount}
              deltaPct={dive.deltaPct}
              txnCount={dive.txnCount}
              currentLabel={buckets[activeIndex] ? `${buckets[activeIndex].label} (to date)` : ''}
              previousLabel={prevBucket?.label ?? ''}
            />
          )}

          <div className="flex max-w-[95%] flex-wrap gap-2 self-start">
            {suggestions.map((s) => (
              <button
                key={s}
                onClick={() => send(s)}
                className="rounded-full border px-3.5 py-2 text-[11.5px] font-semibold"
                style={{ background: 'var(--surface)', borderColor: 'rgba(180,76,246,.4)', color: 'var(--accent-link)' }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div
          className="mt-3.5 flex items-center gap-2 rounded-full border py-1.5 pl-4.5 pr-1.5"
          style={{ background: 'var(--surface)', borderColor: 'var(--border-strong)' }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && send(input)}
            placeholder="Ask about your money…"
            className="flex-1 bg-transparent text-[13px] outline-none"
            style={{ color: 'var(--text)' }}
          />
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
            style={{ background: 'var(--surface-2)', color: 'var(--text-2)' }}
          >
            <Mic size={17} strokeWidth={1.8} />
          </div>
          <button
            onClick={() => send(input)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
            style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
          >
            <ArrowUp size={17} strokeWidth={2.2} color="#fff" />
          </button>
        </div>
      </div>
    </Screen>
  )
}

function AssistantBubble({ text }: { text: string }) {
  return (
    <div
      className="max-w-[88%] self-start rounded-[20px] rounded-bl-[6px] border p-3.5 text-[13px] leading-relaxed"
      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
    >
      {text}
    </div>
  )
}

function AssistantDiningInsight({
  currentAmount,
  previousAmount,
  deltaPct,
  txnCount,
  currentLabel,
  previousLabel,
}: {
  currentAmount: number
  previousAmount: number
  deltaPct: number | null | 'new'
  txnCount: number
  currentLabel: string
  previousLabel: string
}) {
  if (txnCount === 0) {
    return (
      <div
        className="max-w-[88%] self-start rounded-[20px] rounded-bl-[6px] border p-3.5 text-[13px] leading-relaxed"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
      >
        No Dining transactions recorded for {currentLabel || 'this month'} yet.
      </div>
    )
  }

  const changeText =
    typeof deltaPct === 'number' ? `${deltaPct >= 0 ? 'naik' : 'turun'} ${Math.abs(Math.round(deltaPct))}%` : null
  const changeColor = typeof deltaPct === 'number' && deltaPct >= 0 ? 'var(--text-neg)' : 'var(--text-pos)'
  const isNewCategory = deltaPct === 'new'

  const maxAmt = Math.max(currentAmount, previousAmount, 1)
  const prevHeight = Math.max(6, Math.round((previousAmount / maxAmt) * 100))
  const curHeight = Math.max(6, Math.round((currentAmount / maxAmt) * 100))

  return (
    <div
      className="max-w-[88%] self-start rounded-[20px] rounded-bl-[6px] border p-3.5"
      style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
    >
      <div className="text-[13px] leading-relaxed" style={{ color: 'var(--text-2)' }}>
        Dining bulan ini <b className="tnum" style={{ color: 'var(--text)' }}>{formatAmount(currentAmount, 'IDR')}</b>
        {changeText && previousLabel && (
          <>
            {' '}
            —{' '}
            <b className="tnum" style={{ color: changeColor }}>
              {changeText}
            </b>{' '}
            dari {previousLabel} ({formatAmount(previousAmount, 'IDR')})
          </>
        )}
        {isNewCategory && ' — kategori baru bulan ini'}.
      </div>
      {previousLabel && (
        <div className="mt-3 rounded-[14px] p-3" style={{ background: 'var(--surface-2)' }}>
          <div className="flex justify-between text-[10.5px]" style={{ color: 'var(--text-3)' }}>
            <div>{previousLabel}</div>
            <div>{currentLabel}</div>
          </div>
          <div className="mt-2 flex h-[52px] items-end gap-2">
            <div className="flex-1 rounded-t-[8px] rounded-b-[3px]" style={{ background: '#3A3A44', height: `${prevHeight}%` }} />
            <div
              className="flex-1 rounded-t-[8px] rounded-b-[3px]"
              style={{ background: 'linear-gradient(180deg,#B44CF6,#7C3AED)', height: `${curHeight}%` }}
            />
          </div>
          <div className="mt-2 flex justify-between text-[11px] font-bold tnum">
            <div style={{ color: 'var(--text-3)' }}>{formatAmount(previousAmount, 'IDR')}</div>
            <div>{formatAmount(currentAmount, 'IDR')}</div>
          </div>
        </div>
      )}
      <div className="mt-2.5 text-[10px]" style={{ color: 'var(--text-3)' }}>
        from {txnCount} transaction{txnCount === 1 ? '' : 's'} · owner: All
      </div>
    </div>
  )
}
