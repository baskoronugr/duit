import { EmptyChartState } from './common'
import { formatAmount } from '../../data/currency'
import type { SankeyData, SankeyLink, SankeyNode } from '../../data/analysis'

const NODE_WIDTH = 12
const NODE_GAP = 10
const COLUMN_GAP = 190
const RIGHT_LABEL_ROOM = 172
const PAD_X = 6
const PAD_TOP = 12
/** Nodes shorter than this (px) skip their inline label — avoids overlapping text on thin slices. */
const MIN_LABEL_HEIGHT = 15

interface Pos {
  y0: number
  y1: number
}

/** Longest-path depth from each node's roots (nodes with no incoming link) — assigns a Sankey column per node without hardcoding node ids, so the layout works for any acyclic flow shape. */
function columnsFor(nodes: SankeyNode[], links: SankeyLink[]): SankeyNode[][] {
  const incomingSources = new Map<string, string[]>()
  for (const l of links) {
    const list = incomingSources.get(l.target) ?? []
    list.push(l.source)
    incomingSources.set(l.target, list)
  }

  const depthCache = new Map<string, number>()
  function depthOf(id: string, path: Set<string>): number {
    if (depthCache.has(id)) return depthCache.get(id)!
    if (path.has(id)) return 0 // cycle guard — shouldn't occur for real cash-flow data
    const sources = incomingSources.get(id)
    if (!sources || sources.length === 0) {
      depthCache.set(id, 0)
      return 0
    }
    const nextPath = new Set(path).add(id)
    const d = 1 + Math.max(...sources.map((s) => depthOf(s, nextPath)))
    depthCache.set(id, d)
    return d
  }

  const columns: SankeyNode[][] = []
  for (const node of nodes) {
    const d = depthOf(node.id, new Set())
    ;(columns[d] ??= []).push(node)
  }
  return columns.filter((c): c is SankeyNode[] => Array.isArray(c))
}

/**
 * Hand-rolled Sankey diagram (no charting library): nodes laid out in columns by flow depth,
 * links drawn as filled cubic-bezier ribbons whose thickness is proportional to `value`. Guards
 * empty/all-zero data and divide-by-zero in the layout math — every path stays finite.
 */
export function SankeyChart({ data, height = 260 }: { data: SankeyData; height?: number }) {
  const totalValue = data.nodes.reduce((sum, n) => sum + Math.max(0, n.value), 0)
  if (data.nodes.length === 0 || data.links.length === 0 || totalValue <= 0) {
    return <EmptyChartState height={height} label="No cash flow recorded yet this month" />
  }

  const columns = columnsFor(data.nodes, data.links)
  const colX = columns.map((_, i) => PAD_X + i * (NODE_WIDTH + COLUMN_GAP))
  const width = colX[colX.length - 1] + NODE_WIDTH + RIGHT_LABEL_ROOM
  const nodeColumnX = new Map<string, number>()
  columns.forEach((col, i) => col.forEach((n) => nodeColumnX.set(n.id, colX[i])))

  const usableH = Math.max(1, height - PAD_TOP * 2)
  const maxNodesInColumn = Math.max(1, ...columns.map((c) => c.length))
  const maxColumnTotal = Math.max(1, ...columns.map((c) => c.reduce((s, n) => s + Math.max(0, n.value), 0)))
  const gap = maxNodesInColumn > 1 ? Math.min(NODE_GAP, (usableH * 0.4) / (maxNodesInColumn - 1)) : 0
  const valueScale = Math.max(1e-9, (usableH - gap * Math.max(0, maxNodesInColumn - 1)) / maxColumnTotal)

  const nodePos = new Map<string, Pos>()
  for (const col of columns) {
    let cursor = PAD_TOP
    for (const n of col) {
      const h = Math.max(1, Math.max(0, n.value) * valueScale)
      nodePos.set(n.id, { y0: cursor, y1: cursor + h })
      cursor += h + gap
    }
  }

  // Stack each node's connected links proportionally across its own height, so link widths on a
  // node's edge always sum to that node's rendered height (conserves the visual flow).
  const sourceAnchors: Pos[] = new Array(data.links.length)
  const targetAnchors: Pos[] = new Array(data.links.length)
  function stack(nodeId: string, entries: { link: SankeyLink; idx: number }[], into: Pos[]) {
    const pos = nodePos.get(nodeId)
    const node = data.nodes.find((n) => n.id === nodeId)
    if (!pos || !node) return
    const nodeHeight = pos.y1 - pos.y0
    const nodeValue = Math.max(1e-9, node.value)
    let cursor = pos.y0
    for (const { link, idx } of entries) {
      const h = (Math.max(0, link.value) / nodeValue) * nodeHeight
      into[idx] = { y0: cursor, y1: cursor + h }
      cursor += h
    }
  }
  const bySource = new Map<string, { link: SankeyLink; idx: number }[]>()
  const byTarget = new Map<string, { link: SankeyLink; idx: number }[]>()
  data.links.forEach((link, idx) => {
    ;(bySource.get(link.source) ?? bySource.set(link.source, []).get(link.source)!).push({ link, idx })
    ;(byTarget.get(link.target) ?? byTarget.set(link.target, []).get(link.target)!).push({ link, idx })
  })
  for (const [nodeId, entries] of bySource) stack(nodeId, entries, sourceAnchors)
  for (const [nodeId, entries] of byTarget) stack(nodeId, entries, targetAnchors)

  const gradientColors = Array.from(new Set(data.links.map((l) => l.color)))
  const gradId = (color: string) => `sankey-grad-${color.replace('#', '')}`

  return (
    <div style={{ width: '100%' }}>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-label="Cash flow Sankey diagram">
        <defs>
          {gradientColors.map((color) => (
            <linearGradient key={color} id={gradId(color)} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor={color} stopOpacity="0.5" />
              <stop offset="1" stopColor={color} stopOpacity="0.22" />
            </linearGradient>
          ))}
        </defs>

        {data.links.map((link, idx) => {
          const sx = (nodeColumnX.get(link.source) ?? 0) + NODE_WIDTH
          const tx = nodeColumnX.get(link.target) ?? 0
          const sAnchor = sourceAnchors[idx]
          const tAnchor = targetAnchors[idx]
          if (!sAnchor || !tAnchor) return null
          const midX = (sx + tx) / 2
          const d = [
            `M ${sx} ${sAnchor.y0}`,
            `C ${midX} ${sAnchor.y0} ${midX} ${tAnchor.y0} ${tx} ${tAnchor.y0}`,
            `L ${tx} ${tAnchor.y1}`,
            `C ${midX} ${tAnchor.y1} ${midX} ${sAnchor.y1} ${sx} ${sAnchor.y1}`,
            'Z',
          ].join(' ')
          return <path key={`${link.source}->${link.target}-${idx}`} d={d} fill={`url(#${gradId(link.color)})`} />
        })}

        {columns.map((col, ci) =>
          col.map((n) => {
            const pos = nodePos.get(n.id)
            if (!pos) return null
            const x = colX[ci]
            const h = pos.y1 - pos.y0
            const showLabel = h >= MIN_LABEL_HEIGHT
            const midY = (pos.y0 + pos.y1) / 2
            return (
              <g key={n.id}>
                <rect x={x} y={pos.y0} width={NODE_WIDTH} height={h} rx={3} fill={n.color} />
                {showLabel && (
                  <>
                    <text x={x + NODE_WIDTH + 8} y={midY - 3} fontSize="11" fontWeight={700} fill="var(--text)">
                      {n.label}
                    </text>
                    <text x={x + NODE_WIDTH + 8} y={midY + 11} fontSize="10" className="tnum" fill="var(--text-3)">
                      {formatAmount(n.value, 'IDR')}
                    </text>
                  </>
                )}
              </g>
            )
          })
        )}
      </svg>
    </div>
  )
}
