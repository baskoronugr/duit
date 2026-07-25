/** Shared "no data yet" placeholder used by every chart component when it has nothing to draw. */
export function EmptyChartState({
  height = 160,
  width = '100%',
  label = 'No data yet',
}: {
  height?: number
  width?: number | string
  label?: string
}) {
  return (
    <div
      className="flex items-center justify-center rounded-[16px] px-3 text-center text-[11.5px]"
      style={{ height, width, background: 'var(--surface-2)', color: 'var(--text-3)' }}
    >
      {label}
    </div>
  )
}
