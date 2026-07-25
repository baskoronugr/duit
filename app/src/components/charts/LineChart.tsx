import { EmptyChartState } from './common'

export interface LinePoint {
  x: string
  y: number
}

export interface LineSeries {
  points: LinePoint[]
  color: string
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

  const labels = Array.from(new Set(allPoints.map((p) => p.x))).sort()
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
            {l}
          </text>
        ))}
      </svg>
    </div>
  )
}
