import { useState } from 'react'
import { Users } from 'lucide-react'
import { Screen, Surface } from '../components/Screen'
import { BackBar } from '../components/TopBar'
import { ProgressBar } from '../components/ProgressBar'
import { DonutChart } from '../components/charts/DonutChart'
import { formatAmount } from '../data/currency'
import { useCollection } from '../data/useCollection'
import { putTransaction, newId } from '../data/db'
import { liveInputs, portfolioTotals } from '../data/aggregates'
import { usePrices } from '../data/PricesContext'
import type { Account, Transaction, Holding, Goal } from '../data/mockData'
import {
  ownerHousehold,
  sharedSummary,
  netWorthContributionSplit,
  goalsByOwner,
  settleAccounts,
  buildSettleTransaction,
  settlementPeriodKey,
  type OwnerHousehold,
} from '../data/household'

const BAS_GRADIENT = 'linear-gradient(140deg,#B44CF6,#7C3AED)'
const TERE_GRADIENT = 'linear-gradient(140deg,#F472B6,#DB2777)'
const BAS_BORDER = 'rgba(180,76,246,.3)'
const TERE_BORDER = 'rgba(244,114,182,.3)'
const BAS_COLOR = '#B44CF6'
const TERE_COLOR = '#F472B6'
const POSITIVE = 'var(--text-pos)'
const NEGATIVE = 'var(--text-neg)'

type ViewMode = 'side' | 'shared'

function monthTitle(now: Date): string {
  return now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

export function Household() {
  const { items: accounts } = useCollection<Account>('account')
  const { items: txns, reload: reloadTxns } = useCollection<Transaction>('transaction')
  const { items: holdings } = useCollection<Holding>('holding')
  const { items: goals } = useCollection<Goal>('goal')
  usePrices() // subscribe so the page re-renders when live prices refresh
  const { fx, cryptoUsd } = liveInputs()

  const [view, setView] = useState<ViewMode>('side')
  const [settling, setSettling] = useState(false)
  const [settleError, setSettleError] = useState<string | null>(null)

  const now = new Date()
  const year = now.getFullYear()
  const month0 = now.getMonth()
  const sharedOnly = view === 'shared'

  const portfolioValueIdr = portfolioTotals(holdings, fx, cryptoUsd).currentValueIdr

  const bas = ownerHousehold('Bas', accounts, holdings, goals, txns, fx, cryptoUsd, portfolioValueIdr, year, month0, { sharedOnly })
  const tere = ownerHousehold('Tere', accounts, holdings, goals, txns, fx, cryptoUsd, portfolioValueIdr, year, month0, { sharedOnly })

  const shared = sharedSummary(txns, fx, year, month0)
  const nwSplit = netWorthContributionSplit(bas.netWorthIdr, tere.netWorthIdr)
  const goalRows = goalsByOwner(goals, accounts, txns, portfolioValueIdr, fx)

  const { debtor, creditor, amountIdr } = shared.settleUp
  const resolvedAccounts = debtor && creditor ? settleAccounts(debtor, creditor, accounts) : { from: undefined, to: undefined }
  const settleDisabledReason =
    shared.count === 0
      ? 'No shared expenses recorded this month yet.'
      : !debtor || !creditor
      ? shared.isSettled
        ? 'Already settled for this month — nothing more to transfer.'
        : 'Bas and Tere are settled up — nothing to transfer.'
      : !resolvedAccounts.from
        ? `${debtor} has no IDR account to settle from — an IDR account is needed to settle.`
        : !resolvedAccounts.to
          ? `${creditor} has no IDR account to receive the transfer — an IDR account is needed to settle.`
          : null
  const canSettle = settleDisabledReason === null

  async function handleSettle() {
    if (!debtor || !creditor || !resolvedAccounts.from || !resolvedAccounts.to) return
    const ok = window.confirm(
      `Transfer ${formatAmount(amountIdr, 'IDR')} from ${debtor} to ${creditor} to settle shared expenses 50/50?`
    )
    if (!ok) return
    setSettling(true)
    setSettleError(null)
    try {
      const tx = buildSettleTransaction(
        debtor,
        creditor,
        amountIdr,
        resolvedAccounts.from,
        resolvedAccounts.to,
        newId('txn'),
        new Date().toISOString().slice(0, 10),
        settlementPeriodKey(year, month0)
      )
      await putTransaction(tx)
      await reloadTxns()
    } catch {
      setSettleError('Could not record the settlement — please try again.')
    } finally {
      setSettling(false)
    }
  }

  return (
    <Screen wideOnDesktop>
      {/* --- Mobile layout --- */}
      <div className="lg:hidden">
        <BackBar title="Household" />
        <div className="mt-1 text-[12px]" style={{ color: 'var(--text-3)' }}>
          {monthTitle(now)} · who earned, who spent, what&rsquo;s shared
        </div>
        <div className="mt-4">
          <ViewToggle value={view} onChange={setView} />
        </div>

        <div className="mt-4 flex flex-col gap-3.5">
          <OwnerCard stat={bas} gradient={BAS_GRADIENT} border={BAS_BORDER} sharedOnly={sharedOnly} />
          <OwnerCard stat={tere} gradient={TERE_GRADIENT} border={TERE_BORDER} sharedOnly={sharedOnly} />
        </div>

        <div className="mt-3.5 flex flex-col gap-3.5">
          <SharedExpensesCard
            shared={shared}
            canSettle={canSettle}
            settling={settling}
            disabledReason={settleDisabledReason}
            settleError={settleError}
            onSettle={handleSettle}
          />
          {view === 'side' && (
            <>
              <NetWorthCard split={nwSplit} bas={bas} tere={tere} />
              <GoalsCard goals={goalRows} />
            </>
          )}
        </div>
      </div>

      {/* --- Desktop layout --- */}
      <div className="hidden lg:block">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-2xl font-extrabold tracking-[-0.4px]">Household</div>
            <div className="mt-0.5 text-xs" style={{ color: 'var(--text-3)' }}>
              {monthTitle(now)} · who earned, who spent, what&rsquo;s shared
            </div>
          </div>
          <ViewToggle value={view} onChange={setView} />
        </div>

        <div className="mt-5 grid grid-cols-[1fr_1fr_320px] items-start gap-3.5">
          <OwnerCard stat={bas} gradient={BAS_GRADIENT} border={BAS_BORDER} sharedOnly={sharedOnly} />
          <OwnerCard stat={tere} gradient={TERE_GRADIENT} border={TERE_BORDER} sharedOnly={sharedOnly} />
          <div className="flex flex-col gap-3.5">
            <SharedExpensesCard
              shared={shared}
              canSettle={canSettle}
              settling={settling}
              disabledReason={settleDisabledReason}
              settleError={settleError}
              onSettle={handleSettle}
            />
            {view === 'side' && (
              <>
                <NetWorthCard split={nwSplit} bas={bas} tere={tere} />
                <GoalsCard goals={goalRows} />
              </>
            )}
          </div>
        </div>
      </div>
    </Screen>
  )
}

function ViewToggle({ value, onChange }: { value: ViewMode; onChange: (v: ViewMode) => void }) {
  const options: { value: ViewMode; label: string }[] = [
    { value: 'side', label: 'Side by side' },
    { value: 'shared', label: 'Shared only' },
  ]
  return (
    <div className="inline-flex gap-[2px] rounded-full border p-1" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            className="rounded-full px-4 py-2 text-[11.5px] transition-colors"
            style={
              active
                ? { background: 'var(--nav-pill)', color: 'var(--nav-pill-ink)', fontWeight: 700 }
                : { color: 'var(--text-3)', fontWeight: 600 }
            }
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

function accountsLabel(stat: OwnerHousehold): string {
  const parts = [`${stat.accountCount} account${stat.accountCount === 1 ? '' : 's'}`]
  if (stat.cardCount > 0) parts.push(`${stat.cardCount} card${stat.cardCount === 1 ? '' : 's'}`)
  return parts.join(' · ')
}

function OwnerCard({
  stat,
  gradient,
  border,
  sharedOnly,
}: {
  stat: OwnerHousehold
  gradient: string
  border: string
  /** True when the page's "Shared only" toggle is active. `spentIdr` is already narrowed to
   *  shared transactions in that mode (see `ownerHousehold`'s `sharedOnly` option), so the "of
   *  which shared" breakout would just repeat the line above it — hidden here. `netWorthIdr` and
   *  `goalWeightFundedIdr` don't respond to the toggle at all (point-in-time figures, not ledger
   *  spend), so they're hidden too rather than shown as unfiltered numbers beside a filtered
   *  "spent" — see item 3 of the fix wave. */
  sharedOnly: boolean
}) {
  const maxCategory = stat.topCategories[0]?.amount ?? 0
  return (
    <Surface className="!p-5" style={{ borderColor: border }}>
      <div className="flex items-center gap-[11px]">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[16px] font-extrabold text-white"
          style={{ background: gradient }}
        >
          {stat.owner[0]}
        </div>
        <div>
          <div className="text-[16px] font-extrabold">{stat.owner}</div>
          <div className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
            {accountsLabel(stat)}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-[11px] text-[12px] tnum">
        <div className="flex justify-between">
          <span style={{ color: 'var(--text-3)' }}>earned</span>
          <b className="tnum" style={{ color: POSITIVE }}>
            +{formatAmount(stat.earnedIdr, 'IDR')}
          </b>
        </div>
        <div className="flex justify-between">
          <span style={{ color: 'var(--text-3)' }}>spent</span>
          <b className="tnum" style={{ color: NEGATIVE }}>
            −{formatAmount(stat.spentIdr, 'IDR')}
          </b>
        </div>
        {!sharedOnly && stat.sharedSpentIdr > 0 && (
          <div className="flex justify-between pl-3">
            <span className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>
              of which shared
            </span>
            <span className="tnum text-[10.5px]" style={{ color: 'var(--text-3)' }}>
              −{formatAmount(stat.sharedSpentIdr, 'IDR')}
            </span>
          </div>
        )}
        {!sharedOnly && (
          <div className="flex justify-between">
            <span style={{ color: 'var(--text-3)' }}>net worth share</span>
            <b className="tnum">{formatAmount(stat.netWorthIdr, 'IDR')}</b>
          </div>
        )}
        <div className="flex justify-between">
          <span style={{ color: 'var(--text-3)' }}>savings rate</span>
          <b className="tnum" style={{ color: stat.savingsRatePercent >= 0 ? POSITIVE : NEGATIVE }}>
            {Math.round(stat.savingsRatePercent)}%
          </b>
        </div>
      </div>

      <div className="mt-4 text-[10.5px] font-bold uppercase tracking-[0.8px]" style={{ color: 'var(--text-3)' }}>
        Top categories
      </div>
      <div className="mt-2.5 flex flex-col gap-2.5">
        {stat.topCategories.length === 0 && (
          <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
            No spending recorded yet.
          </div>
        )}
        {stat.topCategories.map((c) => (
          <div key={c.name} className="flex items-center gap-2.5 text-[11.5px]">
            <div className="w-[62px] shrink-0 truncate" style={{ color: 'var(--text-2)' }}>
              {c.name}
            </div>
            <div className="flex-1">
              <ProgressBar percent={maxCategory > 0 ? (c.amount / maxCategory) * 100 : 0} color={c.color} height={7} />
            </div>
            <div className="w-[84px] shrink-0 text-right font-bold tnum">{formatAmount(c.amount, 'IDR')}</div>
          </div>
        ))}
      </div>

      {!sharedOnly && (
        <div
          className="mt-4 flex items-center justify-between rounded-[14px] px-3.5 py-3"
          style={{ background: 'var(--surface-2)' }}
        >
          <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
            goal weight funded
          </div>
          <div className="text-[12px] font-extrabold tnum">{formatAmount(stat.goalWeightFundedIdr, 'IDR')}</div>
        </div>
      )}
    </Surface>
  )
}

function SharedExpensesCard({
  shared,
  canSettle,
  settling,
  disabledReason,
  settleError,
  onSettle,
}: {
  shared: ReturnType<typeof sharedSummary>
  canSettle: boolean
  settling: boolean
  disabledReason: string | null
  settleError: string | null
  onSettle: () => void
}) {
  const { debtor, creditor, amountIdr } = shared.settleUp
  const basPct = shared.paidSharePercent.Bas
  const terePct = shared.paidSharePercent.Tere

  return (
    <Surface>
      <div className="flex items-center gap-2 text-[13px] font-extrabold">
        <Users size={15} strokeWidth={2} style={{ color: 'var(--accent-link)' }} />
        Shared expenses
      </div>
      <div className="mt-3 text-[22px] font-extrabold tnum">{formatAmount(shared.totalIdr, 'IDR')}</div>
      <div className="mt-0.5 text-[10.5px]" style={{ color: 'var(--text-3)' }}>
        {shared.count} transaction{shared.count === 1 ? '' : 's'} marked shared
      </div>

      {shared.totalIdr > 0 && (
        <>
          <div className="mt-3.5 flex h-[9px] gap-[2px] overflow-hidden rounded-full">
            <div style={{ width: `${basPct}%`, background: BAS_GRADIENT }} />
            <div style={{ width: `${terePct}%`, background: TERE_GRADIENT }} />
          </div>
          <div className="mt-2 flex justify-between text-[10.5px] tnum" style={{ color: 'var(--text-3)' }}>
            <span>Bas paid {Math.round(basPct)}%</span>
            <span>Tere paid {Math.round(terePct)}%</span>
          </div>
        </>
      )}

      <div className="mt-3.5 flex items-center gap-2.5 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
        <div className="flex-1 text-[11.5px]" style={{ color: 'var(--text-2)' }}>
          {shared.count === 0 ? (
            'No shared expenses this month yet.'
          ) : debtor && creditor ? (
            <>
              To split 50/50, {debtor} owes{' '}
              <b className="tnum" style={{ color: 'var(--text)' }}>
                {formatAmount(amountIdr, 'IDR')}
              </b>
            </>
          ) : shared.isSettled ? (
            <>
              Settled —{' '}
              <b className="tnum" style={{ color: POSITIVE }}>
                {formatAmount(shared.settledIdr, 'IDR')}
              </b>{' '}
              transferred this month.
            </>
          ) : (
            'Bas and Tere are settled up.'
          )}
        </div>
        <div title={disabledReason ?? undefined}>
          <button
            onClick={onSettle}
            disabled={!canSettle || settling}
            className="shrink-0 rounded-full px-3.5 py-2 text-[11px] font-bold disabled:cursor-not-allowed disabled:opacity-40"
            style={{ background: 'var(--nav-pill)', color: 'var(--nav-pill-ink)' }}
          >
            {settling ? 'Settling…' : 'Settle'}
          </button>
        </div>
      </div>
      {settleError && (
        <div className="mt-2.5 text-[10.5px]" style={{ color: NEGATIVE }}>
          {settleError}
        </div>
      )}
    </Surface>
  )
}

function NetWorthCard({
  split,
  bas,
  tere,
}: {
  split: { bas: number; tere: number }
  bas: OwnerHousehold
  tere: OwnerHousehold
}) {
  return (
    <Surface>
      <div className="text-[13px] font-extrabold">Net worth contribution</div>
      <div className="mt-3.5 flex items-center gap-4">
        <DonutChart
          slices={[
            { label: 'Bas', value: Math.max(0, bas.netWorthIdr), color: BAS_COLOR },
            { label: 'Tere', value: Math.max(0, tere.netWorthIdr), color: TERE_COLOR },
          ]}
          size={92}
          stroke={14}
        />
        <div className="flex flex-1 flex-col gap-2.5 text-[11.5px]">
          <div className="flex items-center gap-[7px]">
            <span className="h-[9px] w-[9px] rounded-full" style={{ background: BAS_COLOR }} />
            <span className="flex-1" style={{ color: 'var(--text-2)' }}>
              Bas
            </span>
            <b className="tnum">{Math.round(split.bas)}%</b>
          </div>
          <div className="flex items-center gap-[7px]">
            <span className="h-[9px] w-[9px] rounded-full" style={{ background: TERE_COLOR }} />
            <span className="flex-1" style={{ color: 'var(--text-2)' }}>
              Tere
            </span>
            <b className="tnum">{Math.round(split.tere)}%</b>
          </div>
          <div className="text-[10px] leading-[1.4]" style={{ color: 'var(--text-3)' }}>
            split by each owner's accounts and holdings
          </div>
        </div>
      </div>
    </Surface>
  )
}

function GoalsCard({ goals }: { goals: { id: string; name: string; ownerChip: 'B' | 'T'; progressPercent: number }[] }) {
  return (
    <Surface>
      <div className="text-[13px] font-extrabold">Goals by owner</div>
      {goals.length === 0 ? (
        <div className="mt-3 text-[11.5px]" style={{ color: 'var(--text-3)' }}>
          No goals set up yet.
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-[11px] text-[11.5px]">
          {goals.map((g) => (
            <div key={g.id} className="flex items-center gap-2.5">
              <div
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-extrabold"
                style={{
                  background: g.ownerChip === 'T' ? TERE_GRADIENT : BAS_GRADIENT,
                  color: '#fff',
                }}
              >
                {g.ownerChip}
              </div>
              <span className="flex-1 truncate" style={{ color: 'var(--text-2)' }}>
                {g.name}
              </span>
              <b className="tnum">{g.progressPercent}%</b>
            </div>
          ))}
        </div>
      )}
    </Surface>
  )
}

