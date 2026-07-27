import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Plus, Check, X, Pencil, Landmark, CreditCard, Wallet, Layers, Banknote } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Screen, Surface } from '../components/Screen'
import { SyncSection } from '../components/SyncSection'
import { AddAccountForm } from '../components/AddAccountForm'
import { formatAmount, parseFxRateInput, type CurrencyCode } from '../data/currency'
import { type Account, type Transaction } from '../data/mockData'
import { listAccounts, putPriceOverride, deletePriceOverride } from '../data/db'
import { useSync } from '../data/SyncContext'
import { useCollection } from '../data/useCollection'
import { accountBalance } from '../data/aggregates'
import { usePrices } from '../data/PricesContext'
import { fxRateInfo, getFeedFxToIdr, formatAge } from '../data/prices'

/** Same type -> icon/colour mapping the "Your accounts" list uses to render each row. */
const TYPES: { value: Account['type']; label: string; icon: LucideIcon; color: string }[] = [
  { value: 'bank', label: 'Bank', icon: Landmark, color: '#60A5FA' },
  { value: 'credit_card', label: 'Credit card', icon: CreditCard, color: '#F87171' },
  { value: 'pocket', label: 'Pocket', icon: Layers, color: '#F6CE45' },
  { value: 'emoney', label: 'E-money', icon: Wallet, color: '#34D399' },
  { value: 'cash', label: 'Cash', icon: Banknote, color: 'var(--text-2)' },
]

/** Currencies with a settable FX rate — IDR is the base (always 1) and isn't overridable. */
const FX_CURRENCIES: CurrencyCode[] = ['USD', 'JPY', 'SGD', 'CNY']

function typeMeta(t: Account['type']) {
  return TYPES.find((x) => x.value === t) ?? TYPES[0]
}

const SOURCE_LABEL: Record<'manual' | 'live' | 'cached', string> = { manual: 'Manual', live: 'Live', cached: 'Cached' }

export function Settings() {
  const navigate = useNavigate()
  const { changeTick } = useSync()
  const [accounts, setAccounts] = useState<Account[]>([])
  const [adding, setAdding] = useState(false)
  const { items: txns } = useCollection<Transaction>('transaction')
  const { meta, overrides, reloadOverrides } = usePrices()
  const [editingFx, setEditingFx] = useState<CurrencyCode | null>(null)
  const [fxEditValue, setFxEditValue] = useState('')

  const feedFx = getFeedFxToIdr()
  const fxRows = FX_CURRENCIES.map((c) => fxRateInfo(c, overrides, feedFx, meta))

  function startFxEdit(c: CurrencyCode, info: (typeof fxRows)[number]) {
    setEditingFx(c)
    setFxEditValue(String(Math.round(info.rateToIdr)))
  }

  function cancelFxEdit() {
    setEditingFx(null)
    setFxEditValue('')
  }

  async function saveFxOverride(c: CurrencyCode) {
    const parsed = parseFxRateInput(fxEditValue)
    if (parsed === null) return
    await putPriceOverride({ id: c, key: c, kind: 'fx', value: parsed, currency: 'IDR', setAt: Date.now() })
    await reloadOverrides()
    cancelFxEdit()
  }

  async function clearFxOverride(c: CurrencyCode) {
    await deletePriceOverride(c)
    await reloadOverrides()
    cancelFxEdit()
  }

  async function refresh() {
    const docs = await listAccounts()
    setAccounts(docs.map(({ _id, _rev, docType, ...a }) => { void _id; void _rev; void docType; return a }))
  }

  // Load from the local DB, and refetch whenever a sync change arrives.
  useEffect(() => {
    refresh()
  }, [changeTick])

  return (
    <Screen>
      <div className="flex items-center justify-between">
        <Link to="/more">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-full border"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
          >
            <ArrowLeft size={18} strokeWidth={2} />
          </div>
        </Link>
        <div className="text-[16px] font-extrabold">Accounts &amp; cards</div>
        <div className="w-11" />
      </div>

      <div className="mt-1.5 text-center text-[12px]" style={{ color: 'var(--text-3)' }}>
        Add and name your banks, cards, pockets and e-money.
      </div>

      <SyncSection />

      {/* existing accounts */}
      <div className="mt-5 text-[12px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
        Your accounts
      </div>
      <Surface className="mt-2 !px-[18px] !py-1">
        {accounts.map((a, i) => {
          const meta = typeMeta(a.type)
          return (
            <div
              key={a.id}
              onClick={() => navigate(`/accounts/${a.id}/edit`)}
              className="flex cursor-pointer items-center gap-3 py-3"
              style={i < accounts.length - 1 ? { borderBottom: '1px solid var(--border)' } : undefined}
            >
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px]"
                style={{ background: `color-mix(in srgb, ${meta.color} 14%, transparent)`, color: meta.color }}
              >
                <meta.icon size={18} strokeWidth={1.8} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-bold">
                  {a.name}
                  {a.currency !== 'IDR' && (
                    <span className="ml-1.5 rounded px-1 py-0.5 text-[9px] font-bold" style={{ background: 'var(--track)', color: 'var(--text-3)' }}>
                      {a.currency}
                    </span>
                  )}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
                  {meta.label} · {a.owner}
                  {a.parentId ? ` · under ${accounts.find((p) => p.id === a.parentId)?.name ?? ''}` : ''}
                </div>
              </div>
              <div className="text-[12.5px] font-semibold tnum" style={{ color: 'var(--text-2)' }}>
                {formatAmount(accountBalance(a, txns), a.currency)}
              </div>
            </div>
          )
        })}
      </Surface>

      {/* Manual FX rate overrides — Frankfurter already fetches USD/JPY/SGD/CNY live, but the
          household can override any of them by hand and the reason to want to is visible right
          here: source + age per currency. */}
      <div className="mt-5 text-[12px] font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
        Exchange rates
      </div>
      <div className="mt-1.5 text-[11px]" style={{ color: 'var(--text-3)' }}>
        IDR value of 1 unit. Frankfurter refreshes these automatically — override one only if it's wrong.
      </div>
      <Surface className="mt-2 !px-[18px] !py-1">
        <div className="flex items-center gap-3 py-3" style={{ borderBottom: '1px solid var(--border)' }}>
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-bold">IDR</div>
            <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>Base currency</div>
          </div>
          <div className="text-[12.5px] font-semibold tnum" style={{ color: 'var(--text-2)' }}>1</div>
        </div>
        {fxRows.map((info, i) => {
          const isEditing = editingFx === info.currency
          return (
            <div key={info.currency} className="py-3" style={i < fxRows.length - 1 ? { borderBottom: '1px solid var(--border)' } : undefined}>
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-bold">{info.currency}</div>
                  <div className="text-[11px]" style={{ color: info.stale ? '#F59E0B' : 'var(--text-3)' }}>
                    {SOURCE_LABEL[info.source]} · {formatAge(info.setAt)}
                    {info.stale ? ' · stale' : ''}
                  </div>
                </div>
                {!isEditing && (
                  <>
                    <div className="text-right text-[12.5px] font-semibold tnum" style={{ color: 'var(--text-2)' }}>
                      {formatAmount(Math.round(info.rateToIdr), 'IDR')}
                    </div>
                    <button
                      type="button"
                      onClick={() => startFxEdit(info.currency, info)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border"
                      style={{ borderColor: 'var(--border)', color: 'var(--accent-link)' }}
                      aria-label={`Set ${info.currency} rate`}
                    >
                      <Pencil size={13} strokeWidth={2} />
                    </button>
                    {info.source === 'manual' && (
                      <button
                        type="button"
                        onClick={() => void clearFxOverride(info.currency)}
                        className="text-[11px] font-semibold"
                        style={{ color: 'var(--text-3)' }}
                      >
                        Clear
                      </button>
                    )}
                  </>
                )}
              </div>
              {isEditing && (
                <div className="mt-2">
                  <div className="flex items-center gap-2">
                    <input
                      value={fxEditValue}
                      onChange={(e) => setFxEditValue(e.target.value)}
                      placeholder={`IDR per 1 ${info.currency}`}
                      autoFocus
                      className="w-full rounded-[10px] border px-3 py-2 text-[12.5px] tnum outline-none"
                      style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    <button
                      type="button"
                      onClick={() => void saveFxOverride(info.currency)}
                      disabled={parseFxRateInput(fxEditValue) === null}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white disabled:opacity-40"
                      style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
                    >
                      <Check size={14} strokeWidth={2.4} />
                    </button>
                    <button
                      type="button"
                      onClick={cancelFxEdit}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-3)' }}
                    >
                      <X size={14} strokeWidth={2.2} />
                    </button>
                  </div>
                  {/* Preview the parsed value before it's committed — so a re-typed "16.250" is
                      visibly 16,250, never silently misread as 16 (see I7). */}
                  {fxEditValue.trim() !== '' && (
                    <div
                      className="mt-1.5 text-[11px]"
                      style={{ color: parseFxRateInput(fxEditValue) === null ? '#F59E0B' : 'var(--text-3)' }}
                    >
                      {parseFxRateInput(fxEditValue) !== null
                        ? `= ${formatAmount(parseFxRateInput(fxEditValue)!, 'IDR')} per 1 ${info.currency}`
                        : `Enter a plausible rate for ${info.currency}, e.g. ${formatAmount(Math.round(info.rateToIdr), 'IDR')} — dots group thousands, not decimals.`}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </Surface>

      {!adding ? (
        <button
          onClick={() => setAdding(true)}
          className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-[18px] border border-dashed py-3.5 text-[12.5px] font-semibold"
          style={{ background: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--accent-link)' }}
        >
          <Plus size={15} strokeWidth={2.2} /> Add account / card / pocket
        </button>
      ) : (
        <AddAccountForm
          accounts={accounts}
          onAdded={() => {
            void refresh()
            setAdding(false)
          }}
          onCancel={() => setAdding(false)}
        />
      )}
    </Screen>
  )
}
