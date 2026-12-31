import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, HelpCircle, Link2, Lock, Tag } from 'lucide-react'
import {
  getPlayerColor,
  type BalloonPosition,
  type PlayerMeta,
  type TrackerRound,
} from '../../types/tracker'
import type { RoundAnalysis } from '../../lib/trackerGraph'
import {
  BALLOON_RADIUS,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  LEFT_PANEL_HEIGHT,
  LEFT_PANEL_TOP,
  LEFT_ZONE_MAX_X,
  LEFT_ZONE_MIN_X,
  RIGHT_ZONE_MAX_X,
  RIGHT_ZONE_MIN_X,
  SELF_PIN_X,
  SELF_PIN_Y,
  ZONE_DIVIDER_X,
} from '../../lib/trackerPhysics'

interface TrackerCanvasProps {
  round: TrackerRound
  positions: Record<number, BalloonPosition>
  playersMeta: Record<number, PlayerMeta>
  selfPlayerId: number | null
  analysis: RoundAnalysis
  selectedPlayerId: number | null
  showLabelsOnCanvas: boolean
  onSelectPlayer: (playerId: number) => void
  onConnectProtect: (fromId: number, toId: number) => void
  onToggleEliminated: (playerId: number) => void
  onToggleSelf: (playerId: number) => void
  onToggleKnife: (playerId: number) => void
  onToggleLabels: () => void
}

interface ConnectPreview {
  fromId: number
  cursorX: number
  cursorY: number
  targetId: number | null
}

interface DragState {
  playerId: number
  startClientX: number
  startClientY: number
  moved: boolean
}

function getSvgPoint(svg: SVGSVGElement, clientX: number, clientY: number): { x: number; y: number } {
  const ctm = svg.getScreenCTM()
  if (!ctm) return { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 }
  const pt = svg.createSVGPoint()
  pt.x = clientX
  pt.y = clientY
  const transformed = pt.matrixTransform(ctm.inverse())
  return { x: transformed.x, y: transformed.y }
}

function charLabelUnit(ch: string): number {
  if (ch === '…') return 0.8
  if (/^[\u0020-\u007e]$/.test(ch)) return 0.55
  return 1
}

function measureLabelUnits(text: string): number {
  let total = 0
  for (const ch of Array.from(text)) {
    total += charLabelUnit(ch)
  }
  return total
}

function takePrefixByUnits(chars: string[], maxUnits: number): { taken: string; rest: string } {
  let units = 0
  let i = 0
  while (i < chars.length) {
    const u = charLabelUnit(chars[i])
    if (i > 0 && units + u > maxUnits) break
    units += u
    i += 1
  }
  return { taken: chars.slice(0, i).join(''), rest: chars.slice(i).join('') }
}

const LABEL_BREAK_CHARS = new Set(['；', ';', '，', ',', '、'])

function trimLeadingSeparators(text: string): string {
  return text.replace(/^[\s；;，,、]+/, '')
}

function trimTrailingSeparators(text: string): string {
  return text.replace(/[\s；;，,、]+$/, '')
}

function wrapLabelLines(raw: string, maxUnitsPerLine = 7, maxLines = 2): string[] {
  const normalized = raw
    .split(/\r?\n/)
    .map((seg) => seg.trim())
    .filter(Boolean)
  if (normalized.length === 0) return []

  const lines: string[] = []
  const queue = normalized.slice()

  while (queue.length > 0 && lines.length < maxLines) {
    const seg = queue.shift()!
    const isLastLineSlot = lines.length === maxLines - 1

    if (measureLabelUnits(seg) <= maxUnitsPerLine) {
      if (isLastLineSlot && queue.length > 0) {
        const { taken } = takePrefixByUnits(Array.from(seg), maxUnitsPerLine - 0.8)
        lines.push(`${trimTrailingSeparators(taken)}…`)
      } else {
        lines.push(seg)
      }
      continue
    }

    const chars = Array.from(seg)
    if (isLastLineSlot) {
      const { taken } = takePrefixByUnits(chars, maxUnitsPerLine - 0.8)
      lines.push(`${trimTrailingSeparators(taken)}…`)
      break
    }

    // Prefer breaking at the latest natural separator within line 1 when the remainder fits cleanly on line 2
    let breakIdx = -1
    let units = 0
    for (let i = 0; i < chars.length; i += 1) {
      units += charLabelUnit(chars[i])
      if (units > maxUnitsPerLine) break
      if (LABEL_BREAK_CHARS.has(chars[i])) {
        const remainder = trimLeadingSeparators(chars.slice(i + 1).join(''))
        if (remainder.length > 0 && measureLabelUnits(remainder) <= maxUnitsPerLine) {
          breakIdx = i
        }
      }
    }

    if (breakIdx >= 0) {
      const firstLine = chars.slice(0, breakIdx).join('').trimEnd()
      const rest = trimLeadingSeparators(chars.slice(breakIdx + 1).join(''))
      if (firstLine) {
        lines.push(firstLine)
      }
      if (rest) queue.unshift(rest)
    } else {
      const { taken, rest } = takePrefixByUnits(chars, maxUnitsPerLine)
      lines.push(trimTrailingSeparators(taken))
      const cleanedRest = trimLeadingSeparators(rest)
      if (cleanedRest) queue.unshift(cleanedRest)
    }
  }

  return lines
}

function getPlayerNoteLabel(entry: TrackerRound['entries'][number] | undefined): string {
  return entry?.note?.trim() ?? ''
}

interface IdentityBadgeBox {
  text: string
  fill: string
  stroke: string
  strokeWidth: number
  textColor: string
  fontWeight: number
  width: number
  height: number
  rx: number
  offsetX: number
  offsetY: number
  placement: 'right' | 'left'
  title: string
}

function getAlignmentDangerStyle(alignment: PlayerMeta['alignment']): {
  label: string
  dangerTitle: string
  fill: string
  stroke: string
  strokeWidth: number
  textColor: string
  fontWeight: number
} | null {
  if (alignment === 'duck') {
    return {
      label: '偏鸭',
      dangerTitle: '高危（鸭）',
      fill: '#dc2626',
      stroke: '#ffffff',
      strokeWidth: 1.8,
      textColor: '#ffffff',
      fontWeight: 800,
    }
  }
  if (alignment === 'neutral') {
    return {
      label: '中立',
      dangerTitle: '警惕（中立）',
      fill: '#f59e0b',
      stroke: '#ffffff',
      strokeWidth: 1.6,
      textColor: '#ffffff',
      fontWeight: 800,
    }
  }
  if (alignment === 'confirmed_good') {
    return {
      label: '铁好',
      dangerTitle: '铁好（已做实）',
      fill: '#0284c7',
      stroke: '#ffffff',
      strokeWidth: 1.6,
      textColor: '#ffffff',
      fontWeight: 800,
    }
  }
  if (alignment === 'goose') {
    return {
      label: '偏鹅',
      dangerTitle: '安全（鹅）',
      fill: '#dcfce7',
      stroke: '#22c55e',
      strokeWidth: 1.3,
      textColor: '#166534',
      fontWeight: 700,
    }
  }
  return null
}

function computeIdentityBadgeBox(
  id: number,
  pos: BalloonPosition,
  meta: PlayerMeta | undefined,
  analysis: RoundAnalysis,
  positions: Record<number, BalloonPosition>,
): IdentityBadgeBox | null {
  if (!meta) return null
  const roleName = meta.claimedRoleName?.trim() ?? ''
  const style = getAlignmentDangerStyle(meta.alignment)
  if (!roleName && !style) return null

  const text = roleName || style!.label
  const visualStyle = style ?? {
    label: '',
    dangerTitle: '身份猜测',
    fill: '#f1f5f9',
    stroke: '#cbd5e1',
    strokeWidth: 1.2,
    textColor: '#334155',
    fontWeight: 700,
  }

  const width = Math.max(38, Math.ceil(measureLabelUnits(text) * 10 + 14))
  const height = 19
  const rx = 9.5
  const gap = BALLOON_RADIUS + 5

  const partners = analysis.mutualPartners[id] ?? []
  const hasHorizRight = partners.some(
    (pid) => positions[pid] && positions[pid].x > pos.x + 20 && Math.abs(positions[pid].y - pos.y) < 30,
  )
  const hasHorizLeft = partners.some(
    (pid) => positions[pid] && positions[pid].x < pos.x - 20 && Math.abs(positions[pid].y - pos.y) < 30,
  )

  const inRightZone = analysis.rightZoneIds.includes(id)
  const zoneMaxX = inRightZone ? RIGHT_ZONE_MAX_X - 10 : LEFT_ZONE_MAX_X - 10
  const zoneMinX = inRightZone ? RIGHT_ZONE_MIN_X + 10 : LEFT_ZONE_MIN_X + 10
  const fitsRight = pos.x + gap + width <= zoneMaxX
  const fitsLeft = pos.x - gap - width >= zoneMinX

  let placement: 'right' | 'left' = 'right'
  if ((hasHorizRight && !hasHorizLeft && fitsLeft) || (!fitsRight && fitsLeft)) {
    placement = 'left'
  }

  const offsetX = placement === 'right' ? gap : -(gap + width)
  const offsetY = -height / 2

  return {
    text,
    fill: visualStyle.fill,
    stroke: visualStyle.stroke,
    strokeWidth: visualStyle.strokeWidth,
    textColor: visualStyle.textColor,
    fontWeight: visualStyle.fontWeight,
    width,
    height,
    rx,
    offsetX,
    offsetY,
    placement,
    title: `${visualStyle.dangerTitle}：${text}`,
  }
}

interface LabelBox {
  fullLabel: string
  labelLines: string[]
  isTwoLines: boolean
  width: number
  height: number
  rx: number
  offsetX: number
  offsetY: number
  placement: 'bottom' | 'right' | 'left'
}

function computeLabelBox(
  id: number,
  pos: BalloonPosition,
  entry: TrackerRound['entries'][number] | undefined,
  analysis: RoundAnalysis,
  positions: Record<number, BalloonPosition>,
  identityBox: IdentityBadgeBox | null,
): LabelBox | null {
  const fullLabel = getPlayerNoteLabel(entry)
  if (!fullLabel) return null
  const labelLines = wrapLabelLines(fullLabel)
  if (labelLines.length === 0) return null

  const maxUnits = Math.max(...labelLines.map(measureLabelUnits))
  const width = Math.max(38, Math.ceil(maxUnits * 10 + 16))
  const isTwoLines = labelLines.length >= 2
  const height = isTwoLines ? 29 : 17
  const rx = isTwoLines ? 8 : 8.5

  const partners = analysis.mutualPartners[id] ?? []
  const hasDownward = partners.some((pid) => positions[pid] && positions[pid].y - pos.y > 25)
  const hasUpward = partners.some((pid) => positions[pid] && pos.y - positions[pid].y > 10)

  let placement: LabelBox['placement'] = 'bottom'
  let offsetX = -width / 2
  let offsetY = BALLOON_RADIUS + 4.5

  if (hasDownward && !hasUpward) {
    const preferLeft = identityBox?.placement === 'right'
    const fitsRight = pos.x + BALLOON_RADIUS + 6 + width <= RIGHT_ZONE_MAX_X - 14
    const fitsLeft = pos.x - (BALLOON_RADIUS + 6 + width) >= RIGHT_ZONE_MIN_X + 14

    if ((preferLeft && fitsLeft) || (!fitsRight && fitsLeft)) {
      placement = 'left'
      offsetX = -(BALLOON_RADIUS + 6 + width)
      offsetY = -height / 2
    } else if (fitsRight) {
      placement = 'right'
      offsetX = BALLOON_RADIUS + 6
      offsetY = identityBox?.placement === 'right' ? identityBox.offsetY + identityBox.height + 5 : -height / 2
    }
  }

  return {
    fullLabel,
    labelLines,
    isTwoLines,
    width,
    height,
    rx,
    offsetX,
    offsetY,
    placement,
  }
}

interface MutualArrowGeometry {
  tooClose: boolean
  strokeW: number
  baseAX: number
  baseAY: number
  baseBX: number
  baseBY: number
  shaftAX: number
  shaftAY: number
  shaftBX: number
  shaftBY: number
  headAPoints: string
  headBPoints: string
}

function computeMutualArrowGeometry(
  pA: BalloonPosition,
  pB: BalloonPosition,
  overlapStrength: number,
): MutualArrowGeometry {
  const dx = pB.x - pA.x
  const dy = pB.y - pA.y
  const dist = Math.hypot(dx, dy) || 1
  const nx = dx / dist
  const ny = dy / dist
  const px = -ny
  const py = nx
  const rimOffset = BALLOON_RADIUS + 4
  const tipSpan = dist - rimOffset * 2
  const strokeW = 6 + overlapStrength * 1.5

  if (tipSpan < 14) {
    return {
      tooClose: true,
      strokeW,
      baseAX: pA.x,
      baseAY: pA.y,
      baseBX: pB.x,
      baseBY: pB.y,
      shaftAX: pA.x,
      shaftAY: pA.y,
      shaftBX: pB.x,
      shaftBY: pB.y,
      headAPoints: '',
      headBPoints: '',
    }
  }

  const headLen = Math.max(8, Math.min(13.5, tipSpan * 0.34))
  const headHalfW = Math.max(5.5, Math.min(8, headLen * 0.6))

  const tipAX = pA.x + nx * rimOffset
  const tipAY = pA.y + ny * rimOffset
  const tipBX = pB.x - nx * rimOffset
  const tipBY = pB.y - ny * rimOffset

  const baseAX = tipAX + nx * headLen
  const baseAY = tipAY + ny * headLen
  const baseBX = tipBX - nx * headLen
  const baseBY = tipBY - ny * headLen

  // Tuck butt-capped shaft 1.5px inside each arrowhead base so ends never poke out
  const shaftAX = baseAX - nx * 1.5
  const shaftAY = baseAY - ny * 1.5
  const shaftBX = baseBX + nx * 1.5
  const shaftBY = baseBY + ny * 1.5

  const headAPoints = `${tipAX.toFixed(1)},${tipAY.toFixed(1)} ${(baseAX + px * headHalfW).toFixed(1)},${(baseAY + py * headHalfW).toFixed(1)} ${(baseAX - px * headHalfW).toFixed(1)},${(baseAY - py * headHalfW).toFixed(1)}`
  const headBPoints = `${tipBX.toFixed(1)},${tipBY.toFixed(1)} ${(baseBX + px * headHalfW).toFixed(1)},${(baseBY + py * headHalfW).toFixed(1)} ${(baseBX - px * headHalfW).toFixed(1)},${(baseBY - py * headHalfW).toFixed(1)}`

  return {
    tooClose: false,
    strokeW,
    baseAX,
    baseAY,
    baseBX,
    baseBY,
    shaftAX,
    shaftAY,
    shaftBX,
    shaftBY,
    headAPoints,
    headBPoints,
  }
}

function pickClearCurveControlPoint(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  nx: number,
  ny: number,
  defaultAmp: number,
  obstacles: BalloonPosition[],
): { ctrlX: number; ctrlY: number } {
  const midX = (startX + endX) / 2
  const midY = (startY + endY) / 2
  const sign = defaultAmp >= 0 ? 1 : -1
  const base = Math.abs(defaultAmp)
  const candidates = [
    sign * base,
    -sign * base,
    sign * 75,
    -sign * 75,
    sign * 130,
    -sign * 130,
    sign * 190,
    -sign * 190,
    sign * 250,
    -sign * 250,
    sign * 320,
    -sign * 320,
  ]
  const safeClearance = BALLOON_RADIUS + 18

  let best = {
    ctrlX: midX - ny * defaultAmp,
    ctrlY: Math.max(42, Math.min(CANVAS_HEIGHT - 20, midY + nx * defaultAmp)),
  }
  let bestScore = -Infinity

  for (let idx = 0; idx < candidates.length; idx += 1) {
    const amp = candidates[idx]
    const cx = Math.max(24, Math.min(CANVAS_WIDTH - 24, midX - ny * amp))
    const cy = Math.max(42, Math.min(CANVAS_HEIGHT - 20, midY + nx * amp))

    let minDist = Infinity
    for (const obs of obstacles) {
      for (let s = 1; s <= 23; s += 1) {
        const t = s / 24
        const mt = 1 - t
        const px = mt * mt * startX + 2 * mt * t * cx + t * t * endX
        const py = mt * mt * startY + 2 * mt * t * cy + t * t * endY
        const d = Math.hypot(px - obs.x, py - obs.y)
        if (d < minDist) minDist = d
      }
    }

    if (idx === 0 && minDist >= safeClearance) {
      return { ctrlX: cx, ctrlY: cy }
    }

    // Prefer curves that fully clear obstacles while keeping deviation gentle
    const score = minDist >= safeClearance ? 1000 - idx * 35 : minDist - idx * 1.5
    if (score > bestScore) {
      bestScore = score
      best = { ctrlX: cx, ctrlY: cy }
    }
  }

  return best
}

export function TrackerCanvas({
  round,
  positions,
  playersMeta,
  selfPlayerId,
  analysis,
  selectedPlayerId,
  showLabelsOnCanvas,
  onSelectPlayer,
  onConnectProtect,
  onToggleEliminated,
  onToggleSelf,
  onToggleKnife,
  onToggleLabels,
}: TrackerCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const lastClickRef = useRef<{ id: number; time: number } | null>(null)
  const shortcutsRef = useRef<HTMLDivElement | null>(null)
  const [hoveredId, setHoveredId] = useState<number | null>(null)
  const [connectMode, setConnectMode] = useState(true)
  const [connectPreview, setConnectPreview] = useState<ConnectPreview | null>(null)
  const [showShortcuts, setShowShortcuts] = useState(false)

  useEffect(() => {
    if (!showShortcuts) return
    const onDocClick = (e: MouseEvent) => {
      if (shortcutsRef.current && !shortcutsRef.current.contains(e.target as Node)) {
        setShowShortcuts(false)
      }
    }
    window.addEventListener('mousedown', onDocClick)
    return () => window.removeEventListener('mousedown', onDocClick)
  }, [showShortcuts])

  const findTargetBalloon = (x: number, y: number, excludeId: number): number | null => {
    let bestId: number | null = null
    let bestDist = BALLOON_RADIUS + 14
    for (const id of analysis.activeIds) {
      if (id === excludeId) continue
      const p = positions[id]
      if (!p) continue
      const d = Math.hypot(x - p.x, y - p.y)
      if (d < bestDist) {
        bestDist = d
        bestId = id
      }
    }
    return bestId
  }

  function handlePointerDown(e: React.PointerEvent<SVGGElement>, playerId: number) {
    e.stopPropagation()
    const svg = svgRef.current
    if (!svg) return
    const pos = positions[playerId]
    if (!pos) return

    const pt = getSvgPoint(svg, e.clientX, e.clientY)
    e.currentTarget.setPointerCapture(e.pointerId)

    dragRef.current = {
      playerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false,
    }

    const isDead = analysis.eliminatedThisRound.has(playerId)
    if (connectMode && !round.frozen && !isDead) {
      setConnectPreview({ fromId: playerId, cursorX: pt.x, cursorY: pt.y, targetId: null })
    }
  }

  function handlePointerMove(e: React.PointerEvent<SVGGElement>) {
    const svg = svgRef.current
    const drag = dragRef.current
    if (!svg || !drag) return

    const movedDist = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY)
    if (movedDist >= 6) {
      drag.moved = true
    }

    if (connectPreview) {
      const pt = getSvgPoint(svg, e.clientX, e.clientY)
      const targetId = findTargetBalloon(pt.x, pt.y, connectPreview.fromId)
      setConnectPreview({
        ...connectPreview,
        cursorX: pt.x,
        cursorY: pt.y,
        targetId,
      })
    }
  }

  function handlePointerUp(e: React.PointerEvent<SVGGElement>) {
    const drag = dragRef.current
    const preview = connectPreview
    dragRef.current = null
    setConnectPreview(null)

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }

    if (!drag) return

    if (preview && drag.moved && preview.targetId !== null && preview.targetId !== preview.fromId) {
      lastClickRef.current = null
      onConnectProtect(preview.fromId, preview.targetId)
      return
    }

    // Simple click / double-click (also works cleanly when connectMode is OFF, where dragging does nothing)
    if (!drag.moved) {
      const now = Date.now()
      const isDoubleTap =
        lastClickRef.current?.id === drag.playerId && now - lastClickRef.current.time < 420
      onSelectPlayer(drag.playerId)
      if (isDoubleTap) {
        lastClickRef.current = null
        if (!round.frozen && !analysis.eliminatedThisRound.has(drag.playerId)) {
          onToggleKnife(drag.playerId)
        }
      } else {
        lastClickRef.current = { id: drag.playerId, time: now }
      }
    }
  }

  const focusId = hoveredId ?? selectedPlayerId
  const focusHasEdges =
    focusId !== null &&
    (analysis.mutualGroups.some((e) => e.a === focusId || e.b === focusId) ||
      analysis.oneWayGroups.some((e) => e.from === focusId || e.to === focusId))

  const getEdgeOpacity = (a: number, b: number, baseOpacity: number): { opacity: number; focused: boolean } => {
    if (!focusHasEdges || focusId === null) {
      return { opacity: baseOpacity, focused: false }
    }
    const connected = a === focusId || b === focusId
    return { opacity: connected ? 1 : 0.42, focused: connected }
  }

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs flex flex-col flex-1 min-h-0">
      <div className="shrink-0 flex items-center justify-between gap-2.5 rounded-t-2xl border-b border-slate-200/80 bg-slate-50/70 px-3 py-1.5">
        <div className="flex min-w-0 flex-1 items-center overflow-x-auto whitespace-nowrap text-xs sm:text-[13px]">
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-bold text-amber-700">
              <AlertTriangle className="h-4 w-4" />
              单保({analysis.suspectSoloIds.length})
            </span>
            {analysis.suspectSoloIds.length === 0 ? (
              <span className="text-xs text-slate-400">无</span>
            ) : (
              analysis.suspectSoloIds.map((id) => {
                const c = getPlayerColor(id)
                return (
                  <button
                    key={`sus-${id}`}
                    type="button"
                    onClick={() => onSelectPlayer(id)}
                    style={{ backgroundColor: c.bg, color: c.text }}
                    className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-extrabold shadow-2xs hover:scale-105 cursor-pointer"
                  >
                    {id}号
                  </button>
                )
              })
            )}
          </div>

          <span className="mx-5 h-4 w-px shrink-0 bg-slate-200" aria-hidden="true" />

          <div className="flex shrink-0 items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-bold text-indigo-700">
              <AlertTriangle className="h-4 w-4" />
              未互保({analysis.contradictions.length})
            </span>
            {analysis.contradictions.length === 0 ? (
              <span className="text-xs text-slate-400">无</span>
            ) : (
              <>
                {analysis.contradictions.slice(0, 6).map((item) => (
                  <button
                    key={`c-${item.from}-${item.to}`}
                    type="button"
                    onClick={() => onSelectPlayer(item.from)}
                    className="rounded-full border border-amber-300 bg-amber-50/70 px-2.5 py-0.5 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    {item.from}→{item.to}未互保
                  </button>
                ))}
                {analysis.contradictions.length > 6 && (
                  <span
                    title={analysis.contradictions
                      .slice(6)
                      .map((item) => item.message)
                      .join('\n')}
                    className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700"
                  >
                    +{analysis.contradictions.length - 6}
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div className="relative" ref={shortcutsRef}>
            <button
              type="button"
              onClick={() => setShowShortcuts((v) => !v)}
              title="快捷键说明"
              aria-label="快捷键说明"
              aria-expanded={showShortcuts}
              className={`inline-flex h-[32px] w-[32px] items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                showShortcuts
                  ? 'border-sky-300 bg-sky-50 text-sky-700'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800'
              }`}
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            {showShortcuts && (
              <div className="absolute right-0 top-10 z-30 w-60 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg">
                <p className="mb-2 font-bold text-slate-800">快捷操作</p>
                <ul className="space-y-1.5 text-slate-600">
                  <li className="flex items-center justify-between gap-2">
                    <span>切换玩家</span>
                    <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">← / →</kbd>
                  </li>
                  <li className="flex items-center justify-between gap-2">
                    <span>带刀切换</span>
                    <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">双击 / K</kbd>
                  </li>
                  <li className="flex items-center justify-between gap-2">
                    <span>连线保人</span>
                    <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">直接拖拽球</kbd>
                  </li>
                  <li className="flex items-center justify-between gap-2">
                    <span>撤销上一步</span>
                    <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">Ctrl / ⌘ + Z</kbd>
                  </li>
                </ul>
              </div>
            )}
          </div>
          {!round.frozen && (
            <button
              type="button"
              onClick={() => setConnectMode((v) => !v)}
              title={
                connectMode
                  ? '当前处于连线中：拖动圆球可直接连线保人（点击关闭连线，关闭后拖拽球无效）'
                  : '已关闭连线（拖拽圆球无效），点击重新开启连线模式'
              }
              aria-pressed={connectMode}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer ${
                connectMode
                  ? 'border-amber-500 bg-amber-500 text-white shadow-2xs hover:bg-amber-600'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              {connectMode ? '连线中' : '连线'}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleLabels}
            title="显示/隐藏画布上的备注补充胶囊"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer ${
              showLabelsOnCanvas
                ? 'border-slate-300 bg-white text-slate-800 shadow-2xs'
                : 'border-slate-200 bg-slate-100 text-slate-500 hover:text-slate-700'
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            备注
          </button>
        </div>
      </div>

      <div className="relative flex flex-1 min-h-0 items-center justify-center overflow-hidden rounded-b-2xl bg-[#f4f7fb]">
        {round.frozen && (
          <div className="pointer-events-none absolute bottom-2.5 left-1/2 z-10 -translate-x-1/2 inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50/95 px-3 py-0.5 text-[11px] font-semibold text-indigo-700 shadow-xs backdrop-blur-xs whitespace-nowrap">
            <Lock className="h-3 w-3" />
            第 {round.roundNumber} 轮已冻结 · 只读轨迹回溯
          </div>
        )}

        <svg
          ref={svgRef}
          viewBox={`0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}`}
          preserveAspectRatio="xMidYMid meet"
          className="block w-full h-full max-h-full select-none touch-none"
          role="img"
          aria-label={`第 ${round.roundNumber} 轮左右分区关系图：左侧单走区，右侧保护区（区分双向保护与单向保护）`}
        >
          <defs>
            <pattern id="tracker-dot-grid" width="22" height="22" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.05" fill="#d8e1ef" />
            </pattern>
            <filter id="balloon-shadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#0f172a" floodOpacity="0.16" />
            </filter>
            <marker
              id="arrow-oneway"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#d97706" />
            </marker>
          </defs>

          {/* 50/50 Two-zone background panels: Left = 单走区, Right = 保护区 */}
          <rect
            x={LEFT_ZONE_MIN_X}
            y={LEFT_PANEL_TOP}
            width={LEFT_ZONE_MAX_X - LEFT_ZONE_MIN_X}
            height={LEFT_PANEL_HEIGHT}
            rx={22}
            fill="#ffffff"
            stroke="#e2e8f0"
            strokeWidth="1.5"
          />
          <rect
            x={RIGHT_ZONE_MIN_X}
            y={LEFT_PANEL_TOP}
            width={RIGHT_ZONE_MAX_X - RIGHT_ZONE_MIN_X}
            height={LEFT_PANEL_HEIGHT}
            rx={22}
            fill="rgba(240, 253, 244, 0.55)"
            stroke="#a7f3d0"
            strokeWidth="1.5"
          />
          <rect
            x={RIGHT_ZONE_MIN_X}
            y={LEFT_PANEL_TOP}
            width={RIGHT_ZONE_MAX_X - RIGHT_ZONE_MIN_X}
            height={LEFT_PANEL_HEIGHT}
            rx={22}
            fill="url(#tracker-dot-grid)"
            opacity="0.55"
          />

          {/* Center divider & direction pill */}
          <line
            x1={ZONE_DIVIDER_X}
            y1={28}
            x2={ZONE_DIVIDER_X}
            y2={CANVAS_HEIGHT - 28}
            stroke="#94a3b8"
            strokeWidth="1.5"
            strokeDasharray="6 6"
            opacity="0.6"
          />
          <g transform={`translate(${ZONE_DIVIDER_X}, ${CANVAS_HEIGHT / 2})`}>
            <circle r="13" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
            <text
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="12"
              fontWeight="800"
              fill="#64748b"
            >
              →
            </text>
          </g>

          {/* Zone headers */}
          {(() => {
            const activeSelfId =
              selfPlayerId !== null && analysis.activeIds.includes(selfPlayerId) ? selfPlayerId : null
            const visibleLeftIds = analysis.leftZoneIds.filter((id) => id !== activeSelfId)
            return (
              <>
                <g transform={`translate(${LEFT_ZONE_MIN_X + 16}, 32)`}>
                  <rect x="0" y="-12" width="126" height="24" rx="12" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1" />
                  <text x="12" y="1" dominantBaseline="central" fontSize="11.5" fontWeight="800" fill="#334155">
                    单走区（{visibleLeftIds.length}人）
                  </text>
                  <text x="136" y="1" dominantBaseline="central" fontSize="10.5" fontWeight="500" fill="#64748b">
                    没人保 · 也没保人
                  </text>
                </g>

                {visibleLeftIds.length === 0 && (
                  <text
                    x={(LEFT_ZONE_MIN_X + LEFT_ZONE_MAX_X) / 2}
                    y={CANVAS_HEIGHT / 2 + 12}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="12"
                    fontWeight="500"
                    fill="#94a3b8"
                  >
                    全员均已进入保护区
                  </text>
                )}

                {activeSelfId !== null && (
                  <g transform={`translate(${SELF_PIN_X}, ${SELF_PIN_Y})`} pointerEvents="none">
                    <rect
                      x={-40}
                      y={-38}
                      width={80}
                      height={84}
                      rx={18}
                      fill="rgba(238,242,255,0.75)"
                      stroke="#a5b4fc"
                      strokeWidth="1.4"
                      strokeDasharray="4 3"
                    />
                  </g>
                )}
              </>
            )
          })()}

          <g transform={`translate(${RIGHT_ZONE_MIN_X + 14}, 32)`}>
            <rect x="0" y="-12" width="168" height="24" rx="12" fill="#dcfce7" stroke="#86efac" strokeWidth="1" />
            <text x="12" y="1" dominantBaseline="central" fontSize="11" fontWeight="800" fill="#166534">
              保护区（{analysis.rightZoneIds.length}人 · {analysis.mutualClusters.length}组）
            </text>
            <text x="178" y="1" dominantBaseline="central" fontSize="10.5" fontWeight="500" fill="#15803d">
              双向绿箭头 · 单向橙箭头
            </text>
          </g>

          {/* Right zone empty state */}
          {analysis.mutualClusters.length === 0 && (
            <g transform={`translate(${(RIGHT_ZONE_MIN_X + RIGHT_ZONE_MAX_X) / 2}, ${CANVAS_HEIGHT / 2 + 12})`}>
              <rect
                x="-152"
                y="-44"
                width="304"
                height="88"
                rx="18"
                fill="rgba(255,255,255,0.82)"
                stroke="#86efac"
                strokeWidth="1.5"
                strokeDasharray="6 5"
              />
              <text textAnchor="middle" y="-10" fontSize="13.5" fontWeight="700" fill="#166534">
                暂未出现保护关系
              </text>
              <text textAnchor="middle" y="16" fontSize="11" fontWeight="500" fill="#4b5563">
                拖拽圆球连线后自动移入此区
              </text>
            </g>
          )}

          {/* Layer 0: Frosted cluster backdrops in Right Zone */}
          {analysis.mutualClusters.map((cluster) => {
            const boxMemberIds = cluster.memberIds.filter((id) => id !== selfPlayerId)
            const renderIds = boxMemberIds.length > 0 ? boxMemberIds : cluster.memberIds
            if (boxMemberIds.length === 0) return null
            const pts = renderIds.map((id) => positions[id]).filter(Boolean)
            if (pts.length === 0) return null
            const xs = pts.map((p) => p.x)
            const ys = pts.map((p) => p.y)
            const padX = analysis.mutualClusters.length >= 3 ? 40 : 48
            const padTop = analysis.mutualClusters.length >= 5 ? 64 : 78
            const padBottom = 38
            let minX = Math.min(...xs) - padX
            let maxX = Math.max(...xs) + padX
            let minY = Math.min(...ys) - padTop
            let maxY = Math.max(...ys) + padBottom
            for (const id of cluster.memberIds) {
              const pos = positions[id]
              if (!pos) continue
              const identityBox = computeIdentityBadgeBox(id, pos, playersMeta[id], analysis, positions)
              if (identityBox) {
                minX = Math.min(minX, pos.x + identityBox.offsetX - 10)
                maxX = Math.max(maxX, pos.x + identityBox.offsetX + identityBox.width + 10)
                maxY = Math.max(maxY, pos.y + identityBox.offsetY + identityBox.height + 8)
              }
              if (showLabelsOnCanvas) {
                const box = computeLabelBox(id, pos, round.entries[id], analysis, positions, identityBox)
                if (box) {
                  minX = Math.min(minX, pos.x + box.offsetX - 10)
                  maxX = Math.max(maxX, pos.x + box.offsetX + box.width + 10)
                  maxY = Math.max(maxY, pos.y + box.offsetY + box.height + 8)
                }
              }
            }
            const tag = cluster.hasOneWay
              ? `保护组 #${cluster.index} · ${cluster.memberIds.length}人 · 含单向`
              : `保护组 #${cluster.index} · ${cluster.memberIds.length}人`
            const tagWidth = Math.ceil(measureLabelUnits(tag) * 10.6 + 22)
            const bx = Math.max(RIGHT_ZONE_MIN_X + 8, minX)
            const by = Math.max(54, minY)
            const bw = Math.min(RIGHT_ZONE_MAX_X - 8 - bx, Math.max(maxX - bx, tagWidth + 24))
            const bh = Math.min(CANVAS_HEIGHT - 18 - by, maxY - by)
            return (
              <g key={`cluster-box-${cluster.index}`}>
                <rect
                  x={bx}
                  y={by}
                  width={Math.max(bw, 120)}
                  height={Math.max(bh, 100)}
                  rx={24}
                  fill="rgba(255,255,255,0.82)"
                  stroke={cluster.hasOneWay ? '#fcd34d' : '#6ee7b7'}
                  strokeWidth="1.8"
                />
                <g transform={`translate(${bx + 12}, ${by + 12})`}>
                  <rect
                    x="0"
                    y="-9"
                    width={tagWidth}
                    height="18"
                    rx="9"
                    fill={cluster.hasOneWay ? '#fef3c7' : '#d1fae5'}
                  />
                  <text
                    x={tagWidth / 2}
                    y="0.5"
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="10"
                    fontWeight="800"
                    fill={cluster.hasOneWay ? '#b45309' : '#065f46'}
                  >
                    {tag}
                  </text>
                </g>
              </g>
            )
          })}

          {/* Layer 1: One-way protection arrows (unified amber solid, "单向保护" pill) */}
          {analysis.oneWayGroups.map((edge) => {
            const pFrom = positions[edge.from]
            const pTo = positions[edge.to]
            if (!pFrom || !pTo) return null
            const dx = pTo.x - pFrom.x
            const dy = pTo.y - pFrom.y
            const dist = Math.hypot(dx, dy) || 1
            const nx = dx / dist
            const ny = dy / dist
            const startX = pFrom.x + nx * (BALLOON_RADIUS + 3)
            const startY = pFrom.y + ny * (BALLOON_RADIUS + 3)
            const endX = pTo.x - nx * (BALLOON_RADIUS + 5)
            const endY = pTo.y - ny * (BALLOON_RADIUS + 5)
            const defaultAmp = dist > 220 ? -24 : 0
            const obstacles = analysis.activeIds
              .filter((oid) => oid !== edge.from && oid !== edge.to && positions[oid])
              .map((oid) => positions[oid])
            const { ctrlX, ctrlY } =
              defaultAmp === 0 &&
              obstacles.every((o) => {
                for (let s = 1; s <= 11; s += 1) {
                  const t = s / 12
                  const px = startX + (endX - startX) * t
                  const py = startY + (endY - startY) * t
                  if (Math.hypot(px - o.x, py - o.y) < BALLOON_RADIUS + 16) return false
                }
                return true
              })
                ? { ctrlX: (startX + endX) / 2, ctrlY: (startY + endY) / 2 }
                : pickClearCurveControlPoint(
                    startX,
                    startY,
                    endX,
                    endY,
                    nx,
                    ny,
                    defaultAmp || 28,
                    obstacles,
                  )
            const labelX = 0.25 * startX + 0.5 * ctrlX + 0.25 * endX
            const labelY = 0.25 * startY + 0.5 * ctrlY + 0.25 * endY
            const { opacity, focused } = getEdgeOpacity(edge.from, edge.to, 0.96)
            const strokeW = 2.8 + (focused ? 0.6 : 0)
            const strokeColor = '#d97706'
            const pillWidth = 46

            return (
              <g
                key={`oneway-${edge.from}-${edge.to}`}
                style={{ opacity, transition: 'opacity 180ms ease' }}
              >
                <path
                  d={`M ${startX} ${startY} Q ${ctrlX} ${ctrlY} ${endX} ${endY}`}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={strokeW + 3}
                  strokeLinecap="round"
                  strokeOpacity={0.9}
                />
                <path
                  d={`M ${startX} ${startY} Q ${ctrlX} ${ctrlY} ${endX} ${endY}`}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={strokeW}
                  markerEnd="url(#arrow-oneway)"
                />
                <g transform={`translate(${labelX}, ${labelY})`}>
                  <rect
                    x={-pillWidth / 2}
                    y={-8.5}
                    width={pillWidth}
                    height={17}
                    rx={8.5}
                    fill="#fef3c7"
                    stroke={strokeColor}
                    strokeWidth="1.4"
                  />
                  <text
                    textAnchor="middle"
                    y="0.5"
                    dominantBaseline="central"
                    fontSize="8.5"
                    fontWeight="800"
                    fill="#b45309"
                  >
                    单向保护
                  </text>
                </g>
              </g>
            )
          })}

          {/* Layer 3: Mutual protection thick emerald bidirectional arrows ("双向保护" pill) */}
          {analysis.mutualGroups.map((edge) => {
            const pA = positions[edge.a]
            const pB = positions[edge.b]
            if (!pA || !pB) return null
            const geom = computeMutualArrowGeometry(pA, pB, edge.overlapStrength)
            const { opacity, focused } = getEdgeOpacity(edge.a, edge.b, 0.98)
            const midX = (pA.x + pB.x) / 2
            const midY = (pA.y + pB.y) / 2
            const strokeW = geom.strokeW + (focused ? 0.8 : 0)
            if (geom.tooClose) {
              return (
                <g
                  key={`mutual-${edge.a}-${edge.b}`}
                  style={{ opacity, transition: 'opacity 180ms ease' }}
                >
                  <line
                    x1={pA.x}
                    y1={pA.y}
                    x2={pB.x}
                    y2={pB.y}
                    stroke="#ffffff"
                    strokeWidth={strokeW + 4}
                    strokeLinecap="round"
                    strokeOpacity={0.95}
                  />
                  <line
                    x1={pA.x}
                    y1={pA.y}
                    x2={pB.x}
                    y2={pB.y}
                    stroke="#10b981"
                    strokeWidth={strokeW}
                    strokeLinecap="round"
                    strokeOpacity={0.96}
                  />
                </g>
              )
            }
            return (
              <g
                key={`mutual-${edge.a}-${edge.b}`}
                style={{ opacity, transition: 'opacity 180ms ease' }}
              >
                {/* Soft emerald aura pass */}
                <line
                  x1={geom.shaftAX}
                  y1={geom.shaftAY}
                  x2={geom.shaftBX}
                  y2={geom.shaftBY}
                  stroke="#10b981"
                  strokeWidth={strokeW + 8}
                  strokeLinecap="round"
                  strokeOpacity={focused ? 0.34 : 0.2}
                />
                {/* White halo pass */}
                <line
                  x1={geom.shaftAX}
                  y1={geom.shaftAY}
                  x2={geom.shaftBX}
                  y2={geom.shaftBY}
                  stroke="#ffffff"
                  strokeWidth={strokeW + 4}
                  strokeLinecap="butt"
                  strokeOpacity={0.95}
                />
                <polygon
                  points={geom.headAPoints}
                  fill="#ffffff"
                  stroke="#ffffff"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
                <polygon
                  points={geom.headBPoints}
                  fill="#ffffff"
                  stroke="#ffffff"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />

                {/* Foreground solid emerald shaft + arrowheads */}
                <line
                  x1={geom.shaftAX}
                  y1={geom.shaftAY}
                  x2={geom.shaftBX}
                  y2={geom.shaftBY}
                  stroke="#10b981"
                  strokeWidth={strokeW}
                  strokeLinecap="butt"
                  strokeOpacity={0.98}
                />
                <polygon points={geom.headAPoints} fill="#059669" />
                <polygon points={geom.headBPoints} fill="#059669" />

                {/* Midpoint "双向保护" pill */}
                <g transform={`translate(${midX}, ${midY})`}>
                  <rect
                    x={-23}
                    y={-8.5}
                    width={46}
                    height={17}
                    rx={8.5}
                    fill="#059669"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                  <text
                    textAnchor="middle"
                    y="0.5"
                    dominantBaseline="central"
                    fontSize="8.5"
                    fontWeight="800"
                    fill="#ffffff"
                  >
                    双向保护
                  </text>
                </g>
              </g>
            )
          })}

          {/* Live drag-to-protect preview arrow */}
          {connectPreview &&
            dragRef.current?.moved &&
            positions[connectPreview.fromId] && (() => {
            const pFrom = positions[connectPreview.fromId]
            const targetPos =
              connectPreview.targetId !== null ? positions[connectPreview.targetId] : null
            const endX = targetPos ? targetPos.x : connectPreview.cursorX
            const endY = targetPos ? targetPos.y : connectPreview.cursorY
            const dx = endX - pFrom.x
            const dy = endY - pFrom.y
            const dist = Math.hypot(dx, dy) || 1
            const startX = pFrom.x + (dx / dist) * (BALLOON_RADIUS + 2)
            const startY = pFrom.y + (dy / dist) * (BALLOON_RADIUS + 2)
            const lineEndX = targetPos ? targetPos.x - (dx / dist) * (BALLOON_RADIUS + 5) : endX
            const lineEndY = targetPos ? targetPos.y - (dy / dist) * (BALLOON_RADIUS + 5) : endY
            return (
              <g pointerEvents="none">
                <line
                  x1={startX}
                  y1={startY}
                  x2={lineEndX}
                  y2={lineEndY}
                  stroke="#d97706"
                  strokeWidth="3.2"
                  strokeDasharray="6 4"
                  markerEnd="url(#arrow-oneway)"
                />
                {targetPos && (
                  <circle
                    cx={targetPos.x}
                    cy={targetPos.y}
                    r={BALLOON_RADIUS + 6}
                    fill="none"
                    stroke="#d97706"
                    strokeWidth="2.8"
                  />
                )}
              </g>
            )
          })()}

          {/* Layer 4: Player balloons */}
          {analysis.activeIds.map((id) => {
            const pos = positions[id]
            if (!pos) return null
            const color = getPlayerColor(id)
            const entry = round.entries[id]
            const meta = playersMeta[id]
            const isSelected = selectedPlayerId === id
            const isDeadNow = analysis.eliminatedThisRound.has(id)
            const soloLevel = analysis.soloByPlayer[id] ?? 'none'

            const identityBox = computeIdentityBadgeBox(id, pos, meta, analysis, positions)
            const labelBox = showLabelsOnCanvas
              ? computeLabelBox(id, pos, entry, analysis, positions, identityBox)
              : null

            const isKnife = !isDeadNow && Boolean(meta?.hasKnife)

            return (
              <g
                key={`balloon-${id}`}
                transform={`translate(${pos.x}, ${pos.y})`}
                className={
                  round.frozen
                    ? 'cursor-pointer'
                    : connectMode
                      ? 'cursor-crosshair'
                      : 'cursor-pointer'
                }
                onPointerEnter={() => setHoveredId(id)}
                onPointerLeave={() => setHoveredId((curr) => (curr === id ? null : curr))}
                onPointerDown={(e) => handlePointerDown(e, id)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onClick={(e) => e.stopPropagation()}
                role="button"
                aria-label={`${id}号玩家${isDeadNow ? '（本轮出局）' : soloLevel === 'pure_solo' ? '（单走）' : soloLevel === 'suspect_solo' ? '（单保）' : '（互保）'}${isKnife ? '（带刀）' : ''}`}
              >
                {/* Selected ring: single crisp contour hugging the balloon */}
                {isSelected && (
                  <circle
                    r={BALLOON_RADIUS + 4}
                    fill="none"
                    stroke="#0f172a"
                    strokeWidth="2.5"
                    strokeOpacity="0.9"
                  />
                )}

                {/* Main balloon body: thinner white rim, clean shadow */}
                <circle
                  r={BALLOON_RADIUS}
                  fill={isDeadNow ? '#94a3b8' : color.bg}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                  filter="url(#balloon-shadow)"
                />

                {/* Glossy highlight */}
                {!isDeadNow && (
                  <ellipse
                    cx="-8"
                    cy="-11"
                    rx="9.5"
                    ry="5"
                    fill="rgba(255,255,255,0.28)"
                    transform="rotate(-24 -8 -11)"
                  />
                )}

                {/* Player number */}
                <text
                  y={0}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="19"
                  fontWeight="900"
                  fill={isDeadNow ? '#f8fafc' : color.text}
                >
                  {id}
                </text>

                {/* Selected-balloon quick action pills (top-center: 标出局; plus 选为自己 if unset, or 取消自己 on self) */}
                {isSelected && !round.frozen && (() => {
                  const showSelfAction = !isDeadNow && (selfPlayerId === null || selfPlayerId === id)
                  return (
                    <g transform={`translate(0, ${-BALLOON_RADIUS - 19})`}>
                      <g
                        transform={`translate(${showSelfAction ? -28 : 0}, 0)`}
                        className="cursor-pointer group"
                        role="button"
                        tabIndex={0}
                        aria-label={isDeadNow ? `取消${id}号出局` : `标记${id}号出局`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onPointerUp={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation()
                          onToggleEliminated(id)
                        }}
                      >
                        <rect
                          x={isDeadNow ? -26 : -22}
                          y={-10}
                          width={isDeadNow ? 52 : 44}
                          height={20}
                          rx={10}
                          fill={isDeadNow ? '#059669' : '#0f172a'}
                          stroke="#ffffff"
                          strokeWidth="1.5"
                          className={isDeadNow ? 'transition-colors group-hover:fill-emerald-700' : 'transition-colors group-hover:fill-rose-600'}
                        />
                        <text
                          textAnchor="middle"
                          y="0.5"
                          dominantBaseline="central"
                          fontSize="9.5"
                          fontWeight="800"
                          fill="#ffffff"
                        >
                          {isDeadNow ? '取消出局' : '标出局'}
                        </text>
                      </g>

                      {showSelfAction && (
                        <g
                          transform="translate(24, 0)"
                          className="cursor-pointer group"
                          role="button"
                          tabIndex={0}
                          aria-label={selfPlayerId === id ? `取消${id}号自己` : `选${id}号为自己`}
                          onPointerDown={(e) => e.stopPropagation()}
                          onPointerUp={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation()
                            onToggleSelf(id)
                          }}
                        >
                          <rect
                            x={-26}
                            y={-10}
                            width={52}
                            height={20}
                            rx={10}
                            fill={selfPlayerId === id ? '#64748b' : '#4f46e5'}
                            stroke="#ffffff"
                            strokeWidth="1.5"
                            className={
                              selfPlayerId === id
                                ? 'transition-colors group-hover:fill-slate-700'
                                : 'transition-colors group-hover:fill-indigo-700'
                            }
                          />
                          <text
                            textAnchor="middle"
                            y="0.5"
                            dominantBaseline="central"
                            fontSize="9.5"
                            fontWeight="800"
                            fill="#ffffff"
                          >
                            {selfPlayerId === id ? '取消自己' : '选为自己'}
                          </text>
                        </g>
                      )}
                    </g>
                  )
                })()}

                {/* Pinned self indicator badge */}
                {selfPlayerId === id && !isDeadNow && (
                  <g transform={`translate(0, ${BALLOON_RADIUS - 2})`} pointerEvents="none">
                    <rect
                      x={-18}
                      y={-8.5}
                      width={36}
                      height={17}
                      rx={8.5}
                      fill="#4f46e5"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                    <text
                      textAnchor="middle"
                      y="0.5"
                      dominantBaseline="central"
                      fontSize="9.5"
                      fontWeight="800"
                      fill="#ffffff"
                    >
                      自己
                    </text>
                  </g>
                )}

                {/* Corner status badge: eliminated or knife carrier (clickable to cancel knife; double-click balloon toggles directly) */}
                {isDeadNow ? (
                  <g transform={`translate(${BALLOON_RADIUS - 2}, ${-BALLOON_RADIUS + 2})`}>
                    <rect
                      x={-15}
                      y={-9}
                      width={30}
                      height={18}
                      rx={9}
                      fill="#475569"
                      stroke="#ffffff"
                      strokeWidth="1.6"
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="9.5"
                      fontWeight="800"
                      fill="#ffffff"
                    >
                      出局
                    </text>
                  </g>
                ) : isKnife ? (
                  <g
                    transform={`translate(${BALLOON_RADIUS - 2}, ${-BALLOON_RADIUS + 2})`}
                    className={!round.frozen ? 'cursor-pointer group' : undefined}
                    role={!round.frozen ? 'button' : undefined}
                    tabIndex={!round.frozen ? 0 : undefined}
                    aria-label={!round.frozen ? `取消${id}号带刀` : '已标记带刀'}
                    onPointerDown={!round.frozen ? (e) => e.stopPropagation() : undefined}
                    onPointerUp={!round.frozen ? (e) => e.stopPropagation() : undefined}
                    onClick={
                      !round.frozen
                        ? (e) => {
                            e.stopPropagation()
                            onToggleKnife(id)
                          }
                        : undefined
                    }
                  >
                    <title>{!round.frozen ? '已标记带刀（点击取消）' : '已标记带刀'}</title>
                    <rect
                      x={-21}
                      y={-9.5}
                      width={hoveredId === id && !round.frozen ? 52 : 42}
                      height={19}
                      rx={9.5}
                      fill="#dc2626"
                      stroke="#ffffff"
                      strokeWidth="1.6"
                      className={!round.frozen ? 'transition-colors group-hover:fill-red-700' : undefined}
                    />
                    <path
                      d="M -14.5 3.5 L -11.5 0.5 M -12.8 -0.8 L -9.2 2.8 M -11.5 0.5 L -6.5 -4.5 L -5.5 -4.5 L -5.5 -3.5 L -10.5 1.5"
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <text
                      x={6}
                      y={0.5}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="9.5"
                      fontWeight="800"
                      fill="#ffffff"
                    >
                      带刀
                    </text>
                    {hoveredId === id && !round.frozen && (
                      <path
                        d="M 20 -2.6 L 25.2 2.6 M 25.2 -2.6 L 20 2.6"
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        opacity="0.92"
                      />
                    )}
                  </g>
                ) : null}

                {/* Identity / role guess badge placed beside the balloon, colored by danger level */}
                {identityBox && (
                  <g transform={`translate(${identityBox.offsetX}, ${identityBox.offsetY})`}>
                    <title>{identityBox.title}</title>
                    <rect
                      x={0}
                      y={0}
                      width={identityBox.width}
                      height={identityBox.height}
                      rx={identityBox.rx}
                      fill={identityBox.fill}
                      stroke={identityBox.stroke}
                      strokeWidth={identityBox.strokeWidth}
                    />
                    <text
                      x={identityBox.width / 2}
                      y={identityBox.height / 2 + 0.5}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="9.5"
                      fontWeight={identityBox.fontWeight}
                      fill={identityBox.textColor}
                    >
                      {identityBox.text}
                    </text>
                  </g>
                )}

                {/* Optional canvas label (claimed role / note preview, up to 2 lines) */}
                {labelBox && (
                  <g transform={`translate(${labelBox.offsetX}, ${labelBox.offsetY})`}>
                    <title>{labelBox.fullLabel.replace('\n', ' · ')}</title>
                    <rect
                      x={0}
                      y={0}
                      width={labelBox.width}
                      height={labelBox.height}
                      rx={labelBox.rx}
                      fill="rgba(255,255,255,0.96)"
                      stroke="#cbd5e1"
                      strokeWidth="1"
                    />
                    {labelBox.isTwoLines ? (
                      <>
                        <text
                          x={labelBox.width / 2}
                          y={9}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize="9.5"
                          fontWeight="600"
                          fill="#334155"
                        >
                          {labelBox.labelLines[0]}
                        </text>
                        <text
                          x={labelBox.width / 2}
                          y={20.5}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize="9.5"
                          fontWeight="600"
                          fill="#334155"
                        >
                          {labelBox.labelLines[1]}
                        </text>
                      </>
                    ) : (
                      <text
                        x={labelBox.width / 2}
                        y={8.5}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize="9.5"
                        fontWeight="600"
                        fill="#334155"
                      >
                        {labelBox.labelLines[0]}
                      </text>
                    )}
                  </g>
                )}
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}
