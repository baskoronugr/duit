import { EmptyChartState } from './common'

export interface DonutSlice {
  label: string
  value: number
  color: string
}

/**
 * Proportional donut (category breakdown / portfolio allocation) built from stacked ring
 * segments. Guards divide-by-zero when total value is 0 with a placeholder instead of NaN
 * dasharray math.
 */
export function DonutChart({
  slices,
  size = 140,
  stroke = 18,
  centerLabel,
  centerSub,
}: {
  slices: DonutSlice[]
  size?: number
  stroke?: number
  centerLabel?: string
  centerSub?: string
}) {
  const positive = slices.filter((s) => s.value > 0)
  const total = positive.reduce((sum, s) => sum + s.value, 0)

  if (total <= 0) return <EmptyChartState height={size} width={size} />

  const r = (size - stroke) / 2
  const c = size / 2
  const circumference = 2 * Math.PI * r

  let cumulative = 0

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Donut chart">
        <circle cx={c} cy={c} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        {positive.map((s, i) => {
          const frac = s.value / total
          const dash = frac * circumference
          const offset = -cumulative * circumference
          cumulative += frac
          return (
            <circle
              key={i}
              cx={c}
              cy={c}
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth={stroke}
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={offset}
              transform={`rotate(-90 ${c} ${c})`}
              strokeLinecap={positive.length > 1 ? 'butt' : 'round'}
            />
          )
        })}
      </svg>
      {(centerLabel || centerSub) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          {centerLabel && (
            <div className="text-[13px] font-extrabold tnum" style={{ color: 'var(--text)' }}>
              {centerLabel}
            </div>
          )}
          {centerSub && (
            <div className="text-[9.5px]" style={{ color: 'var(--text-3)' }}>
              {centerSub}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
