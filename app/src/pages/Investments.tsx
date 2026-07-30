import { useState } from 'react'
import { RefreshCw, Pencil, X, Check } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Screen, Surface } from '../components/Screen'
import { formatAmount, parseShorthandAmount } from '../data/currency'
import { useCollection } from '../data/useCollection'
import { holdingValue, portfolioTotals, liveInputs } from '../data/aggregates'
import { usePrices } from '../data/PricesContext'
import { putPriceOverride, deletePriceOverride } from '../data/db'
import { findHoldingOverride, formatAge, isStaleTimestamp } from '../data/prices'
import type { Holding } from '../data/mockData'

const CLASS_ORDER: Holding['assetClass'][] = ['Gold', 'Stocks', 'Reksadana', 'Crypto']
const CLASS_COLOR: Record<Holding['assetClass'], string> = {
  Gold: '#F6CE45',
  Stocks: '#B44CF6',
  Reksadana: '#2DD4BF',
  Crypto: '#FB923C',
}

function fmtQty(q: number, unit: string): string {
  const n = q.toLocaleString('id-ID', { maximumFractionDigits: unit === 'coin' ? 4 : 2 })
  return `${n} ${unit}`
}

export function Investments() {
  const navigate = useNavigate()
  const { items } = useCollection<Holding>('holding')
  const { fx, cryptoUsd } = liveInputs()
  const { meta, refreshing, refresh, overrides, reloadOverrides } = usePrices()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')

  const freshnessLabel = meta.fetchedAt === null ? 'prices not loaded yet' : `prices updated ${formatAge(meta.fetchedAt)}`

  const overrideFor = (id: string) => findHoldingOverride(id, overrides)
  const values = items.map((h) => holdingValue(h, fx, cryptoUsd, overrideFor))
  const valueById = new Map(values.map((v) => [v.holding.id, v]))
  const totals = portfolioTotals(items, fx, cryptoUsd, overrideFor)
  const currentIdr = totals.currentValueIdr
  const gainIdr = totals.gainIdr
  const gainPct = totals.gainPercent

  function startEdit(h: Holding) {
    const existing = findHoldingOverride(h.id, overrides)
    setEditingId(h.id)
    setEditValue(existing ? String(existing.value) : String(h.currentValue))
  }

  function cancelEdit() {
    setEditingId(null)
    setEditValue('')
  }

  async function saveOverride(h: Holding) {
    const parsed = parseShorthandAmount(editValue, h.priceCurrency)
    if (parsed === null || parsed < 0) return
    await putPriceOverride({ id: h.id, key: h.id, kind: 'holding', value: parsed, currency: h.priceCurrency, setAt: Date.now() })
    await reloadOverrides()
    cancelEdit()
  }

  async function clearOverride(h: Holding) {
    await deletePriceOverride(h.id)
    await reloadOverrides()
    cancelEdit()
  }

  const byClass = CLASS_ORDER.map((cls) => ({
    cls,
    color: CLASS_COLOR[cls],
    rows: items.filter((h) => h.assetClass === cls),
    valueIdr: items
      .filter((h) => h.assetClass === cls)
      .reduce((s, h) => s + (valueById.get(h.id)?.valueIdr ?? 0), 0),
  })).filter((g) => g.rows.length > 0)

  return (
    <Screen>
      <div className="flex items-center justify-between">
        <div className="text-[18px] font-extrabold">Investments</div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={refreshing}
          className="flex items-center gap-1.5 rounded-full border px-3.5 py-2.5 text-[11.5px] font-semibold disabled:opacity-60"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--border)',
            color: meta.stale ? '#F59E0B' : 'var(--text-2)',
          }}
        >
          <RefreshCw size={12} strokeWidth={2.2} className={refreshing ? 'animate-spin' : ''} />
          {freshnessLabel}
        </button>
      </div>

      <div
        className="mt-4 rounded-[24px] p-5 shadow-[0_16px_40px_rgba(124,58,237,0.35)]"
        style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
      >
        <div className="text-xs font-semibold text-white/85">Portfolio value</div>
        <div className="mt-2 text-[30px] font-extrabold tracking-[-0.5px] tnum text-white">
          ≈ {formatAmount(Math.round(currentIdr), 'IDR')}
        </div>
        <div className="mt-1 text-[11px] tnum text-white/75">consolidated IDR · {freshnessLabel}</div>
        <div className="mt-3.5 flex gap-2">
          <div
            className="rounded-full px-3 py-1.5 text-[11.5px] font-bold tnum"
            style={{ background: 'rgba(0,0,0,.22)', color: gainIdr >= 0 ? '#7EF0C4' : '#FCA5A5' }}
          >
            {gainIdr >= 0 ? '+' : ''}
            {formatAmount(Math.round(gainIdr), 'IDR')} all-time
          </div>
          <div className="rounded-full px-3 py-1.5 text-[11.5px] font-bold tnum" style={{ background: '#F5F5F7', color: '#111114' }}>
            {gainPct >= 0 ? '↑' : '↓'} {Math.abs(gainPct).toFixed(1).replace('.', ',')}%
          </div>
        </div>
      </div>

      {currentIdr > 0 && (
        <>
          <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
            {byClass.map((g) => (
              <div key={g.cls} style={{ width: `${(g.valueIdr / currentIdr) * 100}%`, background: g.color }} />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-3.5 text-[10.5px]" style={{ color: 'var(--text-3)' }}>
            {byClass.map((g) => (
              <div key={g.cls} className="flex items-center gap-1.5">
                <div className="h-[7px] w-[7px] rounded-full" style={{ background: g.color }} />
                {g.cls} {Math.round((g.valueIdr / currentIdr) * 100)}%
              </div>
            ))}
          </div>
        </>
      )}

      {byClass.map((g) => (
        <div key={g.cls}>
          <div className="mt-[18px] text-xs font-bold uppercase tracking-[1px]" style={{ color: 'var(--text-3)' }}>
            {g.cls}
          </div>
          <Surface className="mt-2 !px-[18px] !py-1">
            {g.rows.map((h, i) => {
              const v = valueById.get(h.id)
              const valueIdr = v?.valueIdr ?? h.currentValue
              const gainPercent = v?.gainPercent ?? h.gainPercent
              const live = v?.live ?? false
              const source = v?.source ?? 'fallback'
              const stale = source === 'manual' && isStaleTimestamp(v?.overrideSetAt ?? null)
              // Crypto with no live price (unmapped symbol or a resolver miss) degrades to the
              // stored currentValue — surface that visibly instead of looking indistinguishable
              // from a live-priced row. Only applies when there's no override in play.
              const unavailable = h.assetClass === 'Crypto' && source === 'fallback'
              const isEditing = editingId === h.id

              return (
                <div key={h.id} className="py-3.5" style={i < g.rows.length - 1 ? { borderBottom: '1px solid var(--border)' } : undefined}>
                  <div onClick={() => navigate(`/holdings/${h.id}/edit`)} className="flex cursor-pointer items-center gap-3">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] text-[11px] font-extrabold"
                      style={{ background: `${g.color}24`, color: g.color }}
                    >
                      {h.name.slice(0, 3).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-bold">{h.name}</div>
                      <div className="text-[11px] tnum" style={{ color: 'var(--text-3)' }}>
                        {fmtQty(h.quantity, h.unit)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="flex items-center justify-end gap-1.5 text-[13px] font-bold tnum">
                        {live && (
                          <span className="h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: '#34D399' }} title="Live price" />
                        )}
                        {unavailable && (
                          <span
                            className="h-[6px] w-[6px] shrink-0 rounded-full"
                            style={{ background: '#F59E0B' }}
                            title="Price unavailable — showing manual value"
                          />
                        )}
                        {source === 'manual' && (
                          <span
                            className="h-[6px] w-[6px] shrink-0 rounded-full"
                            style={{ background: stale ? '#F59E0B' : 'var(--accent-link)' }}
                            title={stale ? 'Manual price — set over 7 days ago' : 'Manual price'}
                          />
                        )}
                        {formatAmount(Math.round(valueIdr), 'IDR')}
                      </div>
                      <div className="text-[10px] tnum" style={{ color: gainPercent >= 0 ? 'var(--text-pos)' : 'var(--text-neg)' }}>
                        {gainPercent >= 0 ? '+' : ''}
                        {gainPercent.toFixed(1).replace('.', ',')}%
                      </div>
                    </div>
                  </div>

                  {!isEditing && source !== 'live' && (
                    <div className="mt-1.5 flex items-center gap-2.5 pl-[52px] text-[10.5px]">
                      {source === 'manual' ? (
                        <>
                          <span style={{ color: stale ? '#F59E0B' : 'var(--text-3)' }}>
                            Manual price · {formatAge(v?.overrideSetAt ?? null)}
                            {stale ? ' · over 7 days old' : ''}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              startEdit(h)
                            }}
                            className="flex items-center gap-1 font-semibold"
                            style={{ color: 'var(--accent-link)' }}
                          >
                            <Pencil size={10} strokeWidth={2.2} /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              void clearOverride(h)
                            }}
                            className="font-semibold"
                            style={{ color: 'var(--text-3)' }}
                          >
                            Clear
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            startEdit(h)
                          }}
                          className="flex items-center gap-1 font-semibold"
                          style={{ color: 'var(--accent-link)' }}
                        >
                          <Pencil size={10} strokeWidth={2.2} /> Set price
                        </button>
                      )}
                    </div>
                  )}

                  {isEditing && (
                    <div className="mt-2 flex items-center gap-2 pl-[52px]" onClick={(e) => e.stopPropagation()}>
                      <input
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        placeholder={`Value in ${h.priceCurrency}`}
                        autoFocus
                        className="w-full rounded-[10px] border px-3 py-2 text-[12.5px] tnum outline-none"
                        style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                      />
                      <button
                        type="button"
                        onClick={() => void saveOverride(h)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white"
                        style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
                      >
                        <Check size={14} strokeWidth={2.4} />
                      </button>
                      <button
                        type="button"
                        onClick={cancelEdit}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-3)' }}
                      >
                        <X size={14} strokeWidth={2.2} />
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </Surface>
        </div>
      ))}
    </Screen>
  )
}
