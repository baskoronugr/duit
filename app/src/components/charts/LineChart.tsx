import { EmptyChartState } from './common'

export interface LinePoint {
  /**
   * Stable, unique, sortable key — e.g. 'YYYY-MM' for a monthly series. Determines axis position
   * and de-duplication. Must be unique per period: two points sharing an `x` collapse into one
   * axis slot (this is what previously broke when callers passed a short month name like 'Jul'
   * as `x` — 'Jul 2025' and 'Jul 2026' collided once a series spanned >12 months).
   */
  x: string
  y: number
  /** Short display label for the axis tick, e.g. 'Jul'. Purely cosmetic — defaults to `x` when omitted. */
  label?: string
}

export interface LineSeries {
  points: LinePoint[]
  color: string
}

/** Unique x-axis keys across all series, sorted ascending. Exported so the de-dup/sort contract is unit-testable without rendering SVG. */
// eslint-disable-next-line react-refresh/only-export-components
export function axisKeys(series: LineSeries[]): string[] {
  const allPoints = series.flatMap((s) => s.points)
  return Array.from(new Set(allPoints.map((p) => p.x))).sort()
}

/** Maps each unique x key to its display label (first point with that key wins; falls back to the key itself). */
// eslint-disable-next-line react-refresh/only-export-components
export function axisLabels(series: LineSeries[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const s of series) {
    for (const p of s.points) {
      if (!map.has(p.x)) map.set(p.x, p.label ?? p.x)
    }
  }
  return map
}

/**
 * One or more series over time (net worth / portfolio trend, etc). Hand-rolled SVG, responsive
 * via viewBox + width:100%. A series with a single point renders as a dot instead of a broken
 * line. Guards empty data with a placeholder.
 */
export function LineChart({ series, height = 160 }: { series: LineSeries[]; height?: number }) {
  const allPoints = series.flatMap((s) => s.points)
  if (series.length === 0 || allPoints.length === 0) return <EmptyChartState height={height} />

  const width = 320
  const padX = 10
  const padTop = 10
  const labelH = 18
  const chartH = height - labelH - padTop

  const labels = axisKeys(series)
  const labelText = axisLabels(series)
  const xFor = (x: string) => {
    if (labels.length <= 1) return width / 2
    const idx = labels.indexOf(x)
    return padX + (idx / (labels.length - 1)) * (width - padX * 2)
  }

  const values = allPoints.map((p) => p.y)
  let maxY = Math.max(...values, 0)
  let minY = Math.min(...values, 0)
  if (maxY === minY) {
    maxY += 1
    minY -= 1
  }
  const yFor = (y: number) => padTop + chartH - ((y - minY) / (maxY - minY)) * chartH

  return (
    <div style={{ width: '100%' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height={height}
        preserveAspectRatio="none"
        role="img"
        aria-label="Line chart"
      >
        <line x1={padX} x2={width - padX} y1={yFor(minY)} y2={yFor(minY)} stroke="var(--border)" strokeWidth={1} />
        {series.map((s, si) => {
          if (s.points.length === 0) return null
          if (s.points.length === 1) {
            const p = s.points[0]
            return <circle key={si} cx={xFor(p.x)} cy={yFor(p.y)} r={3.5} fill={s.color} />
          }
          const sorted = [...s.points].sort((a, b) => labels.indexOf(a.x) - labels.indexOf(b.x))
          const d = sorted.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(p.x)} ${yFor(p.y)}`).join(' ')
          return (
            <g key={si}>
              <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
              {sorted.map((p, i) => (
                <circle key={i} cx={xFor(p.x)} cy={yFor(p.y)} r={2.5} fill={s.color} />
              ))}
            </g>
          )
        })}
        {labels.map((l) => (
          <text key={l} x={xFor(l)} y={height - 4} textAnchor="middle" fontSize="9" fill="var(--text-3)">
            {labelText.get(l) ?? l}
          </text>
        ))}
      </svg>
    </div>
  )
}
