import { EmptyChartState } from './common'

export interface BarValue {
  value: number
  color: string
}

export interface BarGroup {
  label: string
  values: BarValue[]
  /** Makes the group clickable (e.g. Analysis's click-to-filter) with a hover/keyboard affordance. */
  onClick?: () => void
  /** Highlights this group's background — marks the currently selected/filtered bucket. */
  active?: boolean
}

/**
 * Grouped bars per label (e.g. income vs spend per month). Hand-rolled SVG, responsive via
 * viewBox + width:100%. Guards divide-by-zero and empty/all-zero data with a placeholder.
 */
export function BarChart({ data, height = 160 }: { data: BarGroup[]; height?: number }) {
  const hasData = data.length > 0 && data.some((g) => g.values.some((v) => v.value > 0))
  if (!hasData) return <EmptyChartState height={height} />

  const width = 320
  const padX = 8
  const labelH = 18
  const chartH = height - labelH
  const maxValue = Math.max(1, ...data.flatMap((g) => g.values.map((v) => Math.max(0, v.value))))
  const groupW = (width - padX * 2) / data.length
  const barsPerGroup = Math.max(1, ...data.map((g) => g.values.length))
  const gap = 3
  const barW = Math.max(2, (groupW - 8 - gap * (barsPerGroup - 1)) / barsPerGroup)

  return (
    <div style={{ width: '100%' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height={height}
        preserveAspectRatio="none"
        role="img"
        aria-label="Bar chart"
      >
        <line x1={padX} x2={width - padX} y1={chartH} y2={chartH} stroke="var(--border)" strokeWidth={1} />
        {data.map((g, gi) => {
          const groupX = padX + gi * groupW
          const barsW = barW * g.values.length + gap * Math.max(0, g.values.length - 1)
          const startX = groupX + (groupW - barsW) / 2
          return (
            <g
              key={gi}
              onClick={g.onClick}
              onKeyDown={
                g.onClick
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        g.onClick!()
                      }
                    }
                  : undefined
              }
              role={g.onClick ? 'button' : undefined}
              tabIndex={g.onClick ? 0 : undefined}
              aria-label={g.onClick ? `Filter to ${g.label}` : undefined}
              aria-pressed={g.onClick ? !!g.active : undefined}
              style={{ cursor: g.onClick ? 'pointer' : undefined, outline: 'none' }}
            >
              {g.onClick && (
                <rect
                  x={groupX + 1}
                  y={0}
                  width={Math.max(0, groupW - 2)}
                  height={chartH}
                  rx={6}
                  fill={g.active ? 'var(--surface-2)' : 'transparent'}
                />
              )}
              {g.values.map((v, vi) => {
                const h = (Math.max(0, v.value) / maxValue) * (chartH - 10)
                const x = startX + vi * (barW + gap)
                const y = chartH - h
                return <rect key={vi} x={x} y={y} width={barW} height={Math.max(0, h)} rx={2} fill={v.color} />
              })}
              <text
                x={groupX + groupW / 2}
                y={height - 4}
                textAnchor="middle"
                fontSize="9"
                fontWeight={g.active ? 700 : 400}
                fill={g.active ? 'var(--text)' : 'var(--text-3)'}
              >
                {g.label}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
