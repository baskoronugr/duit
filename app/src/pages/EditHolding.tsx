import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AddShell, FieldLabel, TextInput, Pills, OwnerToggle, SaveButton } from '../components/AddShell'
import { Screen } from '../components/Screen'
import { parseShorthandAmount, formatAmount, type CurrencyCode } from '../data/currency'
import { putHolding, deleteHolding, deletePriceOverride } from '../data/db'
import { useCollection } from '../data/useCollection'
import { usePrices } from '../data/PricesContext'
import { findHoldingOverride, formatAge, isStaleTimestamp, shouldInvalidateHoldingOverride } from '../data/prices'
import type { Holding } from '../data/mockData'

const ASSET_CLASSES: Holding['assetClass'][] = ['Gold', 'Stocks', 'Reksadana', 'Crypto']
const CURRENCIES: CurrencyCode[] = ['IDR', 'USD', 'JPY', 'SGD', 'CNY']

export function EditHolding() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { items: holdings, loading } = useCollection<Holding>('holding')
  const original = useMemo(() => holdings.find((h) => h.id === id), [holdings, id])
  const { overrides, reloadOverrides } = usePrices()
  const override = original ? findHoldingOverride(original.id, overrides) : undefined

  const [name, setName] = useState('')
  const [assetClass, setAssetClass] = useState<Holding['assetClass']>('Gold')
  const [quantityText, setQuantityText] = useState('')
  const [unit, setUnit] = useState('')
  const [priceCurrency, setPriceCurrency] = useState<CurrencyCode>('IDR')
  const [investedText, setInvestedText] = useState('')
  const [currentValueText, setCurrentValueText] = useState('')
  const [owner, setOwner] = useState('Bas')
  const initialized = useRef(false)

  useEffect(() => {
    if (original && !initialized.current) {
      initialized.current = true
      setName(original.name)
      setAssetClass(original.assetClass)
      setQuantityText(String(original.quantity))
      setUnit(original.unit)
      setPriceCurrency(original.priceCurrency)
      setInvestedText(String(original.invested))
      setCurrentValueText(String(original.currentValue))
      setOwner(original.owner)
    }
  }, [original])

  const parsedQuantity = Number(quantityText)
  const parsedInvested = parseShorthandAmount(investedText)
  const parsedCurrentValue = parseShorthandAmount(currentValueText)
  const canSave =
    !!original &&
    !!name.trim() &&
    quantityText.trim() !== '' &&
    !Number.isNaN(parsedQuantity) &&
    parsedInvested !== null &&
    parsedCurrentValue !== null

  async function save() {
    if (!canSave || !original) return
    const gainPercent =
      parsedInvested! > 0 ? ((parsedCurrentValue! - parsedInvested!) / parsedInvested!) * 100 : original.gainPercent
    await putHolding({
      ...original,
      name: name.trim() || original.name,
      assetClass,
      quantity: parsedQuantity,
      unit: unit.trim() || original.unit,
      priceCurrency,
      invested: parsedInvested!,
      currentValue: parsedCurrentValue!,
      gainPercent,
      owner: owner as 'Bas' | 'Tere',
    })
    if (shouldInvalidateHoldingOverride(override, original.priceCurrency, priceCurrency)) {
      await deletePriceOverride(original.id)
      await reloadOverrides()
    }
    navigate('/investments')
  }

  async function clearOverride() {
    if (!original) return
    await deletePriceOverride(original.id)
    await reloadOverrides()
  }

  async function handleDelete() {
    if (!original) return
    if (!window.confirm(`Delete "${original.name}"? This cannot be undone.`)) return
    await deleteHolding(original.id)
    // Deleting the holding without deleting its override would leave an orphaned priceOverride doc
    // that keeps syncing to both devices with nothing to attach to.
    if (override) {
      await deletePriceOverride(original.id)
    }
    navigate('/investments')
  }

  if (!loading && !original) {
    return (
      <Screen>
        <div className="mt-10 text-center text-[13px]" style={{ color: 'var(--text-3)' }}>
          Holding not found.
        </div>
        <Link to="/investments" className="mt-4 block text-center text-[13px]" style={{ color: 'var(--accent-link)' }}>
          Back to investments
        </Link>
      </Screen>
    )
  }

  if (!original) return null

  return (
    <AddShell title="Edit holding">
      <FieldLabel>Name</FieldLabel>
      <TextInput value={name} onChange={setName} placeholder="Antam Gold, BBCA, Bitcoin…" />

      <FieldLabel>Asset class</FieldLabel>
      <Pills options={ASSET_CLASSES} value={assetClass} onChange={(v) => setAssetClass(v as Holding['assetClass'])} />

      <div className="mt-4 flex gap-3">
        <div className="flex-1">
          <FieldLabel>Quantity</FieldLabel>
          <input
            value={quantityText}
            onChange={(e) => setQuantityText(e.target.value)}
            placeholder="25.5"
            className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] tnum outline-none"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
          />
        </div>
        <div className="flex-1">
          <FieldLabel>Unit</FieldLabel>
          <TextInput value={unit} onChange={setUnit} placeholder="gram, share, unit, coin…" />
        </div>
      </div>

      <FieldLabel>Price currency</FieldLabel>
      <select
        value={priceCurrency}
        onChange={(e) => setPriceCurrency(e.target.value as CurrencyCode)}
        className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] outline-none"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
      >
        {CURRENCIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>

      <FieldLabel>Invested</FieldLabel>
      <input
        value={investedText}
        onChange={(e) => setInvestedText(e.target.value)}
        placeholder="28800000"
        className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] tnum outline-none"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
      />
      {parsedInvested !== null && (
        <div className="mt-1.5 text-[11px] tnum" style={{ color: 'var(--text-3)' }}>
          {formatAmount(parsedInvested, priceCurrency)}
        </div>
      )}

      {override && (
        <div
          className="mt-4 rounded-[16px] border px-3.5 py-3 text-[11.5px]"
          style={{ borderColor: '#F59E0B', background: 'rgba(245,158,11,0.08)', color: 'var(--text-2)' }}
        >
          <div className="font-bold" style={{ color: '#F59E0B' }}>
            Manual price override active
          </div>
          <div className="mt-1 tnum">
            Everywhere else shows {formatAmount(override.value, override.currency)}, manually set {formatAge(override.setAt)}
            {isStaleTimestamp(override.setAt) ? ' (over 7 days old)' : ''}.
          </div>
          <div className="mt-1" style={{ color: 'var(--text-3)' }}>
            Changing "Current value" below won't affect that display while this override is active.
          </div>
          <button
            type="button"
            onClick={() => void clearOverride()}
            className="mt-2 font-bold"
            style={{ color: 'var(--accent-link)' }}
          >
            Clear override
          </button>
        </div>
      )}

      <FieldLabel>Current value</FieldLabel>
      <input
        value={currentValueText}
        onChange={(e) => setCurrentValueText(e.target.value)}
        placeholder="32640000"
        className="mt-2.5 w-full rounded-[16px] border px-4 py-3.5 text-[14px] tnum outline-none"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
      />
      <div className="mt-1.5 text-[11px]" style={{ color: 'var(--text-3)' }}>
        {parsedCurrentValue !== null && `${formatAmount(parsedCurrentValue, priceCurrency)} · `}
        For crypto, the live price shown elsewhere overrides this value — this is only the fallback/manual figure.
      </div>

      <FieldLabel>Owner</FieldLabel>
      <OwnerToggle value={owner} onChange={setOwner} />

      <SaveButton label="Save changes" onClick={save} disabled={!canSave} />

      <button
        onClick={handleDelete}
        className="mt-3 flex h-14 w-full items-center justify-center rounded-full border text-[15px] font-bold"
        style={{ borderColor: '#F87171', color: 'var(--text-neg)', background: 'transparent' }}
      >
        Delete holding
      </button>
    </AddShell>
  )
}
