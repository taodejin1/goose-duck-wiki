import { useRef, useState } from 'react'
import { Eye, EyeOff, Lock, RotateCcw, Tag } from 'lucide-react'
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
  CANVAS_PADDING,
  CANVAS_WIDTH,
  LEFT_ZONE_MAX_X,
  LEFT_ZONE_MIN_X,
  RIGHT_ZONE_MAX_X,
  RIGHT_ZONE_MIN_X,
  ZONE_DIVIDER_X,
  computeLeftZoneSplit,
  partitionLeftZone,
} from '../../lib/trackerPhysics'

interface TrackerCanvasProps {
  round: TrackerRound
  positions: Record<number, BalloonPosition>
  playersMeta: Record<number, PlayerMeta>
  analysis: RoundAnalysis
  selectedPlayerId: number | null
  showMeetLines: boolean
  showLabelsOnCanvas: boolean
  onSelectPlayer: (playerId: number) => void
  onDragPlayer: (playerId: number, x: number, y: number, commit: boolean) => void
  onToggleMeetLines: () => void
  onToggleLabels: () => void
  onRelayout: () => void
}

interface DragState {
  playerId: number
  startClientX: number
  startClientY: number
  offsetX: number
  offsetY: number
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

function clampCoord(val: number, max: number): number {
  return Math.max(CANVAS_PADDING, Math.min(max - CANVAS_PADDING, val))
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
  const gap = BALLOON_RADIUS + 7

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

interface MeetEdgeGeometry {
  d: string
  startHeadPoints: string | null
  endHeadPoints: string | null
  midX: number
  midY: number
}

function buildArrowPolygon(
  tipX: number,
  tipY: number,
  dirX: number,
  dirY: number,
  headLen: number,
  headHalfW: number,
): string {
  const baseX = tipX - dirX * headLen
  const baseY = tipY - dirY * headLen
  const perpX = -dirY
  const perpY = dirX
  return `${tipX.toFixed(1)},${tipY.toFixed(1)} ${(baseX + perpX * headHalfW).toFixed(1)},${(baseY + perpY * headHalfW).toFixed(1)} ${(baseX - perpX * headHalfW).toFixed(1)},${(baseY - perpY * headHalfW).toFixed(1)}`
}

function buildWavyQuadraticPath(
  sx: number,
  sy: number,
  cx: number,
  cy: number,
  ex: number,
  ey: number,
  isCurved: boolean,
  amp: number,
): string {
  const evalPt = (t: number) => {
    if (!isCurved) {
      return { x: sx + (ex - sx) * t, y: sy + (ey - sy) * t }
    }
    const mt = 1 - t
    return {
      x: mt * mt * sx + 2 * mt * t * cx + t * t * ex,
      y: mt * mt * sy + 2 * mt * t * cy + t * t * ey,
    }
  }

  let curveLen = 0
  let prev = evalPt(0)
  for (let i = 1; i <= 20; i += 1) {
    const pt = evalPt(i / 20)
    curveLen += Math.hypot(pt.x - prev.x, pt.y - prev.y)
    prev = pt
  }

  const cycles = Math.max(2, Math.round(curveLen / 18))
  const steps = Math.max(24, Math.min(200, Math.round(curveLen / 3)))
  const parts: string[] = []

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps
    const pt = evalPt(t)
    const tx = isCurved ? 2 * (1 - t) * (cx - sx) + 2 * t * (ex - cx) : ex - sx
    const ty = isCurved ? 2 * (1 - t) * (cy - sy) + 2 * t * (ey - cy) : ey - sy
    const tLen = Math.hypot(tx, ty) || 1
    const normX = -ty / tLen
    const normY = tx / tLen
    const env = Math.min(1, Math.min(t, 1 - t) / 0.12)
    const offset = amp * env * Math.sin(2 * Math.PI * cycles * t)
    const x = pt.x + normX * offset
    const y = pt.y + normY * offset
    parts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
  }

  return parts.join(' ')
}

function computeMeetEdgeGeometry(
  p1: BalloonPosition,
  p2: BalloonPosition,
  mutual: boolean,
): MeetEdgeGeometry {
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  const dist = Math.hypot(dx, dy) || 1
  const nx = dx / dist
  const ny = dy / dist
  const startPad = BALLOON_RADIUS + (mutual ? 4 : 3)
  const endPad = BALLOON_RADIUS + 4
  const startX = p1.x + nx * startPad
  const startY = p1.y + ny * startPad
  const endX = p2.x - nx * endPad
  const endY = p2.y - ny * endPad
  const tipSpan = Math.hypot(endX - startX, endY - startY)

  if (tipSpan < 14) {
    return {
      d: `M ${startX.toFixed(1)} ${startY.toFixed(1)} L ${endX.toFixed(1)} ${endY.toFixed(1)}`,
      startHeadPoints: null,
      endHeadPoints: null,
      midX: (startX + endX) / 2,
      midY: (startY + endY) / 2,
    }
  }

  const isLong = dist > 220
  const arc = isLong ? -Math.min(72, dist * 0.14) : 0
  const midX = (startX + endX) / 2
  const midY = (startY + endY) / 2
  const ctrlX = midX - ny * arc
  const ctrlY = midY + nx * arc
  const curveMidX = isLong ? 0.25 * startX + 0.5 * ctrlX + 0.25 * endX : midX
  const curveMidY = isLong ? 0.25 * startY + 0.5 * ctrlY + 0.25 * endY : midY

  const t0dx = isLong ? ctrlX - startX : endX - startX
  const t0dy = isLong ? ctrlY - startY : endY - startY
  const t0len = Math.hypot(t0dx, t0dy) || 1
  const tan0x = t0dx / t0len
  const tan0y = t0dy / t0len

  const t1dx = isLong ? endX - ctrlX : endX - startX
  const t1dy = isLong ? endY - ctrlY : endY - startY
  const t1len = Math.hypot(t1dx, t1dy) || 1
  const tan1x = t1dx / t1len
  const tan1y = t1dy / t1len

  // ~2x enlarged arrowheads (old marker rendered ~9.7px × 7.6px)
  const headLen = Math.min(18, Math.max(10, tipSpan * (mutual ? 0.28 : 0.34)))
  const headHalfW = headLen * 0.45

  const startHeadPoints = mutual
    ? buildArrowPolygon(startX, startY, -tan0x, -tan0y, headLen, headHalfW)
    : null
  const endHeadPoints = buildArrowPolygon(endX, endY, tan1x, tan1y, headLen, headHalfW)

  const tuck = Math.min(2.5, headLen * 0.16)
  const shaftSX = mutual ? startX + tan0x * (headLen - tuck) : startX
  const shaftSY = mutual ? startY + tan0y * (headLen - tuck) : startY
  const shaftEX = endX - tan1x * (headLen - tuck)
  const shaftEY = endY - tan1y * (headLen - tuck)

  if (mutual) {
    const sMidX = (shaftSX + shaftEX) / 2
    const sMidY = (shaftSY + shaftEY) / 2
    const sCtrlX = sMidX - ny * (arc * 0.85)
    const sCtrlY = sMidY + nx * (arc * 0.85)
    const amp = Math.min(4, Math.max(2.6, tipSpan * 0.045))
    const d = buildWavyQuadraticPath(shaftSX, shaftSY, sCtrlX, sCtrlY, shaftEX, shaftEY, isLong, amp)
    return { d, startHeadPoints, endHeadPoints, midX: curveMidX, midY: curveMidY }
  }

  const d = isLong
    ? `M ${shaftSX.toFixed(1)} ${shaftSY.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${shaftEX.toFixed(1)} ${shaftEY.toFixed(1)}`
    : `M ${shaftSX.toFixed(1)} ${shaftSY.toFixed(1)} L ${shaftEX.toFixed(1)} ${shaftEY.toFixed(1)}`
  return { d, startHeadPoints, endHeadPoints, midX: curveMidX, midY: curveMidY }
}

export function TrackerCanvas({
  round,
  positions,
  playersMeta,
  analysis,
  selectedPlayerId,
  showMeetLines,
  showLabelsOnCanvas,
  onSelectPlayer,
  onDragPlayer,
  onToggleMeetLines,
  onToggleLabels,
  onRelayout,
}: TrackerCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const [draggingId, setDraggingId] = useState<number | null>(null)
  const [hoveredId, setHoveredId] = useState<number | null>(null)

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
      offsetX: pos.x - pt.x,
      offsetY: pos.y - pt.y,
      moved: false,
    }
    setDraggingId(playerId)
  }

  function handlePointerMove(e: React.PointerEvent<SVGGElement>) {
    const drag = dragRef.current
    const svg = svgRef.current
    if (!drag || !svg) return

    const movedDist = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY)
    if (movedDist >= 5) {
      drag.moved = true
    }
    if (!drag.moved || round.frozen) return

    const pt = getSvgPoint(svg, e.clientX, e.clientY)
    const nextX = clampCoord(pt.x + drag.offsetX, CANVAS_WIDTH)
    const nextY = clampCoord(pt.y + drag.offsetY, CANVAS_HEIGHT)
    onDragPlayer(drag.playerId, nextX, nextY, false)
  }

  function handlePointerUp(e: React.PointerEvent<SVGGElement>) {
    const drag = dragRef.current
    const svg = svgRef.current
    if (!drag) return

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }

    if (!drag.moved) {
      onSelectPlayer(drag.playerId)
    } else if (!round.frozen && svg) {
      const pt = getSvgPoint(svg, e.clientX, e.clientY)
      const nextX = clampCoord(pt.x + drag.offsetX, CANVAS_WIDTH)
      const nextY = clampCoord(pt.y + drag.offsetY, CANVAS_HEIGHT)
      onDragPlayer(drag.playerId, nextX, nextY, true)
    }

    dragRef.current = null
    setDraggingId(null)
  }

  const usedArrowIds = new Set<number>()
  for (const edge of analysis.oneWayGroups) {
    usedArrowIds.add(edge.from)
  }

  const { soloIds: leftSoloIds, suspectIds: leftSuspectIds } = partitionLeftZone(analysis)
  const leftSplit = computeLeftZoneSplit(leftSoloIds, leftSuspectIds)

  const focusId = hoveredId ?? selectedPlayerId
  const focusHasEdges =
    focusId !== null &&
    (analysis.mutualGroups.some((e) => e.a === focusId || e.b === focusId) ||
      analysis.oneWayGroups.some((e) => e.from === focusId || e.to === focusId) ||
      (showMeetLines && analysis.meetEdges.some((e) => e.from === focusId || e.to === focusId)))

  const getEdgeOpacity = (a: number, b: number, baseOpacity: number): { opacity: number; focused: boolean } => {
    if (!focusHasEdges || focusId === null) {
      return { opacity: baseOpacity, focused: false }
    }
    const connected = a === focusId || b === focusId
    return { opacity: connected ? 1 : 0.16, focused: connected }
  }

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden flex flex-col flex-1 min-h-0">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200/80 bg-slate-50/70 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-3.5 text-xs sm:text-[13px] text-slate-700">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-3 w-3 rounded-sm bg-slate-200 border border-slate-300" />
            左：单走/孤证
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
            <svg width="26" height="12" viewBox="0 0 26 12" className="shrink-0" aria-hidden="true">
              <line x1="6" y1="6" x2="20" y2="6" stroke="#10b981" strokeWidth="4" strokeLinecap="butt" />
              <polygon points="0.5,6 8,1 8,11" fill="#10b981" />
              <polygon points="25.5,6 18,1 18,11" fill="#10b981" />
            </svg>
            右：互认抱团
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-amber-700">
            <svg width="24" height="12" viewBox="0 0 24 12" className="shrink-0" aria-hidden="true">
              <line x1="0" y1="6" x2="17" y2="6" stroke="#f59e0b" strokeWidth="2.8" />
              <polygon points="23.5,6 16,1.5 16,10.5" fill="#f59e0b" />
            </svg>
            单向抱团
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-sky-700">
            <svg width="28" height="12" viewBox="0 0 28 12" className="shrink-0" aria-hidden="true">
              <path
                d="M 5 6 Q 8 2.5, 11 6 T 17 6 T 23 6"
                fill="none"
                stroke="#0284c7"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
              <polygon points="0.5,6 6.5,2 6.5,10" fill="#0284c7" />
              <polygon points="27.5,6 21.5,2 21.5,10" fill="#0284c7" />
            </svg>
            互为偶遇
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-sky-600">
            <svg width="24" height="12" viewBox="0 0 24 12" className="shrink-0" aria-hidden="true">
              <line x1="0" y1="6" x2="17" y2="6" stroke="#0ea5e9" strokeWidth="1.9" strokeDasharray="2.5 3.5" strokeLinecap="round" />
              <polygon points="23.5,6 16.5,1.8 16.5,10.2" fill="#0ea5e9" />
            </svg>
            偶遇
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMeetLines}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer ${
              showMeetLines
                ? 'border-slate-300 bg-white text-slate-800 shadow-2xs'
                : 'border-slate-200 bg-slate-100 text-slate-500 hover:text-slate-700'
            }`}
          >
            {showMeetLines ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            偶遇箭头
          </button>
          <button
            type="button"
            onClick={onToggleLabels}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer ${
              showLabelsOnCanvas
                ? 'border-slate-300 bg-white text-slate-800 shadow-2xs'
                : 'border-slate-200 bg-slate-100 text-slate-500 hover:text-slate-700'
            }`}
          >
            <Tag className="h-4 w-4" />
            备注/职业
          </button>
          {!round.frozen && (
            <button
              type="button"
              onClick={onRelayout}
              title="解除手动拖动固定并重新按左右分区排布"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs sm:text-[13px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              整理布局
            </button>
          )}
        </div>
      </div>

      <div className="relative flex flex-1 min-h-0 items-center justify-center overflow-hidden bg-[#f4f7fb]">
        {round.frozen && (
          <div className="pointer-events-none absolute right-5 top-12 z-10 inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50/95 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 shadow-xs backdrop-blur-xs">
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
          aria-label={`第 ${round.roundNumber} 轮左右分区关系图：左侧未互认，右侧互认抱团粗箭头互指`}
        >
          <defs>
            <pattern id="tracker-dot-grid" width="22" height="22" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.05" fill="#d8e1ef" />
            </pattern>
            <filter id="balloon-shadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#0f172a" floodOpacity="0.16" />
            </filter>
            {Array.from(usedArrowIds).map((id) => {
              const color = getPlayerColor(id)
              return (
                <marker
                  key={`arrow-${id}`}
                  id={`arrow-${id}`}
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="6.5"
                  markerHeight="6.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill={color.bg} />
                </marker>
              )
            })}
            {analysis.mutualGroups.map((edge) => {
              const posA = positions[edge.a]
              const posB = positions[edge.b]
              if (!posA || !posB) return null
              const cA = getPlayerColor(edge.a)
              const cB = getPlayerColor(edge.b)
              const geom = computeMutualArrowGeometry(posA, posB, edge.overlapStrength)
              return (
                <linearGradient
                  key={`grad-${edge.a}-${edge.b}`}
                  id={`grad-${edge.a}-${edge.b}`}
                  gradientUnits="userSpaceOnUse"
                  x1={geom.baseAX}
                  y1={geom.baseAY}
                  x2={geom.baseBX}
                  y2={geom.baseBY}
                >
                  <stop offset="0%" stopColor={cA.bg} />
                  <stop offset="100%" stopColor={cB.bg} />
                </linearGradient>
              )
            })}
          </defs>

          {/* Left zone panel(s): unified until suspect_solo appears, then split top/bottom */}
          <rect
            x={LEFT_ZONE_MIN_X}
            y={leftSplit.topPanel.y}
            width={LEFT_ZONE_MAX_X - LEFT_ZONE_MIN_X}
            height={leftSplit.topPanel.height}
            rx={22}
            fill="#ffffff"
            stroke="#e2e8f0"
            strokeWidth="1.5"
          />
          {leftSplit.hasSplit && leftSplit.bottomPanel && (
            <rect
              x={LEFT_ZONE_MIN_X}
              y={leftSplit.bottomPanel.y}
              width={LEFT_ZONE_MAX_X - LEFT_ZONE_MIN_X}
              height={leftSplit.bottomPanel.height}
              rx={22}
              fill="rgba(255, 251, 235, 0.72)"
              stroke="#fcd34d"
              strokeWidth="1.5"
            />
          )}
          <rect
            x={RIGHT_ZONE_MIN_X}
            y={14}
            width={RIGHT_ZONE_MAX_X - RIGHT_ZONE_MIN_X}
            height={CANVAS_HEIGHT - 28}
            rx={22}
            fill="rgba(240, 253, 244, 0.55)"
            stroke="#a7f3d0"
            strokeWidth="1.5"
          />
          <rect
            x={RIGHT_ZONE_MIN_X}
            y={14}
            width={RIGHT_ZONE_MAX_X - RIGHT_ZONE_MIN_X}
            height={CANVAS_HEIGHT - 28}
            rx={22}
            fill="url(#tracker-dot-grid)"
            opacity="0.55"
          />

          {/* Center divider & direction pill */}
          <line
            x1={ZONE_DIVIDER_X}
            y1={36}
            x2={ZONE_DIVIDER_X}
            y2={CANVAS_HEIGHT - 36}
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
          <g transform={`translate(${LEFT_ZONE_MIN_X + 16}, ${leftSplit.topPanel.y + 21})`}>
            <rect
              x="0"
              y="-12"
              width={leftSplit.hasSplit ? 116 : 124}
              height="24"
              rx="12"
              fill={leftSplit.hasSplit ? '#fef2f2' : '#f1f5f9'}
              stroke={leftSplit.hasSplit ? '#fca5a5' : '#cbd5e1'}
              strokeWidth="1"
            />
            <text
              x="12"
              y="1"
              dominantBaseline="central"
              fontSize="11.5"
              fontWeight="800"
              fill={leftSplit.hasSplit ? '#b91c1c' : '#334155'}
            >
              单走区（{leftSplit.soloIds.length}人）
            </text>
            <text
              x={leftSplit.hasSplit ? 126 : 134}
              y="1"
              dominantBaseline="central"
              fontSize="10.5"
              fontWeight="500"
              fill="#64748b"
            >
              {leftSplit.hasSplit ? '纯单走 · 暂无任何关联' : '默认在此 · 无双向互认'}
            </text>
          </g>

          {leftSplit.hasSplit && leftSplit.soloIds.length === 0 && (
            <text
              x={(LEFT_ZONE_MIN_X + LEFT_ZONE_MAX_X) / 2}
              y={leftSplit.topPanel.y + 58}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="11"
              fontWeight="500"
              fill="#94a3b8"
            >
              当前暂无纯单走玩家
            </text>
          )}

          {leftSplit.hasSplit && leftSplit.bottomPanel && (
            <g transform={`translate(${LEFT_ZONE_MIN_X + 16}, ${leftSplit.bottomPanel.y + 21})`}>
              <rect x="0" y="-12" width="116" height="24" rx="12" fill="#fef3c7" stroke="#fbbf24" strokeWidth="1" />
              <text x="12" y="1" dominantBaseline="central" fontSize="11.5" fontWeight="800" fill="#b45309">
                孤证区（{leftSplit.suspectIds.length}人）
              </text>
              <text x="126" y="1" dominantBaseline="central" fontSize="10.5" fontWeight="500" fill="#a16207">
                仅有单向抱团或偶遇 · 尚未互认
              </text>
            </g>
          )}

          <g transform={`translate(${RIGHT_ZONE_MIN_X + 14}, 36)`}>
            <rect x="0" y="-12" width="196" height="24" rx="12" fill="#dcfce7" stroke="#86efac" strokeWidth="1" />
            <text x="11" y="1" dominantBaseline="central" fontSize="11" fontWeight="800" fill="#166534">
              已印证抱团区（{analysis.rightZoneIds.length}人 · {analysis.mutualClusters.length}团）
            </text>
            <text x="204" y="1" dominantBaseline="central" fontSize="10.5" fontWeight="500" fill="#15803d">
              互认移入 · 粗箭头互指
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
                暂未出现双向互认抱团
              </text>
              <text textAnchor="middle" y="16" fontSize="11" fontWeight="500" fill="#4b5563">
                互选「和谁抱团」后自动移入并以粗箭头互指
              </text>
            </g>
          )}

          {/* Layer 0: Frosted cluster backdrops in Right Zone */}
          {analysis.mutualClusters.map((cluster) => {
            const pts = cluster.memberIds.map((id) => positions[id]).filter(Boolean)
            if (pts.length === 0) return null
            const xs = pts.map((p) => p.x)
            const ys = pts.map((p) => p.y)
            const padX = analysis.mutualClusters.length >= 3 ? 38 : 44
            const padTop = analysis.mutualClusters.length >= 5 ? 50 : 58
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
            const bx = Math.max(RIGHT_ZONE_MIN_X + 8, minX)
            const by = Math.max(54, minY)
            const bw = Math.min(RIGHT_ZONE_MAX_X - 8 - bx, maxX - bx)
            const bh = Math.min(CANVAS_HEIGHT - 18 - by, maxY - by)
            const tag = `互认团 #${cluster.index} · ${cluster.memberIds.length}人`
            return (
              <g key={`cluster-box-${cluster.index}`}>
                <rect
                  x={bx}
                  y={by}
                  width={Math.max(bw, 120)}
                  height={Math.max(bh, 100)}
                  rx={24}
                  fill="rgba(255,255,255,0.78)"
                  stroke="#6ee7b7"
                  strokeWidth="1.8"
                />
                <g transform={`translate(${bx + 12}, ${by + 12})`}>
                  <rect x="0" y="-9" width={tag.length * 7.8 + 14} height="18" rx="9" fill="#d1fae5" />
                  <text x="8" y="0.5" dominantBaseline="central" fontSize="10" fontWeight="800" fill="#065f46">
                    {tag}
                  </text>
                </g>
              </g>
            )
          })}

          {/* Layer 1: Meet arrows (cool sky-blue, wavy for mutual / dotted for one-way, 2x arrowheads + "遇" badge) */}
          {showMeetLines &&
            analysis.meetEdges.map((edge) => {
              const p1 = positions[edge.from]
              const p2 = positions[edge.to]
              if (!p1 || !p2) return null
              const geom = computeMeetEdgeGeometry(p1, p2, edge.mutual)
              const strokeColor = edge.mutual ? '#0284c7' : '#0ea5e9'
              const badgeStroke = edge.mutual ? '#0284c7' : '#38bdf8'
              const badgeText = edge.mutual ? '#0369a1' : '#0284c7'
              const { opacity, focused } = getEdgeOpacity(edge.from, edge.to, edge.mutual ? 0.68 : 0.56)
              return (
                <g
                  key={`meet-${edge.a}-${edge.b}`}
                  style={{ opacity, transition: 'opacity 180ms ease' }}
                >
                  <path
                    d={geom.d}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={(edge.mutual ? 2.1 : 1.9) + (focused ? 0.5 : 0)}
                    strokeDasharray={edge.mutual ? undefined : '3.5 5.5'}
                    strokeLinecap="round"
                    strokeLinejoin={edge.mutual ? 'round' : undefined}
                  />
                  {geom.startHeadPoints && (
                    <polygon points={geom.startHeadPoints} fill={strokeColor} />
                  )}
                  {geom.endHeadPoints && (
                    <polygon points={geom.endHeadPoints} fill={strokeColor} />
                  )}
                  <g transform={`translate(${geom.midX}, ${geom.midY})`}>
                    <circle r="7.5" fill="#f0f9ff" stroke={badgeStroke} strokeWidth="1.4" />
                    <text
                      textAnchor="middle"
                      y="0.5"
                      dominantBaseline="central"
                      fontSize="8.5"
                      fontWeight="800"
                      fill={badgeText}
                    >
                      遇
                    </text>
                  </g>
                </g>
              )
            })}

          {/* Layer 2: One-way group arrows (ALWAYS solid warm line, distinct from cool non-solid meet lines) */}
          {analysis.oneWayGroups.map((edge) => {
            const pFrom = positions[edge.from]
            const pTo = positions[edge.to]
            if (!pFrom || !pTo) return null
            const color = getPlayerColor(edge.from)
            const dx = pTo.x - pFrom.x
            const dy = pTo.y - pFrom.y
            const dist = Math.hypot(dx, dy) || 1
            const nx = dx / dist
            const ny = dy / dist
            const startX = pFrom.x + nx * (BALLOON_RADIUS + 4)
            const startY = pFrom.y + ny * (BALLOON_RADIUS + 4)
            const endX = pTo.x - nx * (BALLOON_RADIUS + 8)
            const endY = pTo.y - ny * (BALLOON_RADIUS + 8)
            const midX = (startX + endX) / 2
            const midY = (startY + endY) / 2
            const curveAmp = dist > 220 ? (edge.isContradiction ? -34 : -24) : edge.isContradiction ? 18 : 12
            const ctrlX = midX - ny * curveAmp
            const ctrlY = midY + nx * curveAmp
            const labelX = 0.25 * startX + 0.5 * ctrlX + 0.25 * endX
            const labelY = 0.25 * startY + 0.5 * ctrlY + 0.25 * endY
            const { opacity, focused } = getEdgeOpacity(edge.from, edge.to, 0.94)
            const strokeW = (edge.isContradiction ? 3 : 2.5) + (focused ? 0.6 : 0)

            return (
              <g
                key={`oneway-${edge.from}-${edge.to}`}
                style={{ opacity, transition: 'opacity 180ms ease' }}
              >
                <path
                  d={`M ${startX} ${startY} Q ${ctrlX} ${ctrlY} ${endX} ${endY}`}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={strokeW + 2.6}
                  strokeLinecap="round"
                  strokeOpacity={0.85}
                />
                <path
                  d={`M ${startX} ${startY} Q ${ctrlX} ${ctrlY} ${endX} ${endY}`}
                  fill="none"
                  stroke={color.bg}
                  strokeWidth={strokeW}
                  markerEnd={`url(#arrow-${edge.from})`}
                />
                {edge.isContradiction ? (
                  <g transform={`translate(${labelX}, ${labelY})`}>
                    <circle r="8.5" fill="#fef3c7" stroke="#f59e0b" strokeWidth="1.8" />
                    <text
                      textAnchor="middle"
                      y="0.5"
                      dominantBaseline="central"
                      fontSize="10.5"
                      fontWeight="900"
                      fill="#b45309"
                    >
                      !
                    </text>
                  </g>
                ) : (
                  <g transform={`translate(${labelX}, ${labelY})`}>
                    <circle r="7.5" fill="#fff7ed" stroke={color.bg} strokeWidth="1.5" />
                    <text
                      textAnchor="middle"
                      y="0.5"
                      dominantBaseline="central"
                      fontSize="8.5"
                      fontWeight="900"
                      fill="#9a3412"
                    >
                      团
                    </text>
                  </g>
                )}
              </g>
            )
          })}

          {/* Layer 3: Mutual group thick bidirectional arrows (soft emerald glow + "团" midpoint badge) */}
          {analysis.mutualGroups.map((edge) => {
            const pA = positions[edge.a]
            const pB = positions[edge.b]
            if (!pA || !pB) return null
            const cA = getPlayerColor(edge.a)
            const cB = getPlayerColor(edge.b)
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
                    stroke={`url(#grad-${edge.a}-${edge.b})`}
                    strokeWidth={strokeW}
                    strokeLinecap="round"
                    strokeOpacity={0.95}
                  />
                </g>
              )
            }
            return (
              <g
                key={`mutual-${edge.a}-${edge.b}`}
                style={{ opacity, transition: 'opacity 180ms ease' }}
              >
                {/* Soft emerald aura pass echoing the confirmed grouping zone */}
                <line
                  x1={geom.shaftAX}
                  y1={geom.shaftAY}
                  x2={geom.shaftBX}
                  y2={geom.shaftBY}
                  stroke="#10b981"
                  strokeWidth={strokeW + 9}
                  strokeLinecap="round"
                  strokeOpacity={focused ? 0.34 : 0.2}
                />
                {/* White halo pass for crisp separation over crossing lines */}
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
                  strokeWidth="3.2"
                  strokeLinejoin="round"
                />
                <polygon
                  points={geom.headBPoints}
                  fill="#ffffff"
                  stroke="#ffffff"
                  strokeWidth="3.2"
                  strokeLinejoin="round"
                />

                {/* Foreground gradient shaft + solid color arrowheads */}
                <line
                  x1={geom.shaftAX}
                  y1={geom.shaftAY}
                  x2={geom.shaftBX}
                  y2={geom.shaftBY}
                  stroke={`url(#grad-${edge.a}-${edge.b})`}
                  strokeWidth={strokeW}
                  strokeLinecap="butt"
                  strokeOpacity={0.98}
                />
                <polygon points={geom.headAPoints} fill={cA.bg} />
                <polygon points={geom.headBPoints} fill={cB.bg} />

                {/* Midpoint semantic badge */}
                <g transform={`translate(${midX}, ${midY})`}>
                  <circle r="7.5" fill="#059669" stroke="#ffffff" strokeWidth="1.5" />
                  <text
                    textAnchor="middle"
                    y="0.5"
                    dominantBaseline="central"
                    fontSize="8.5"
                    fontWeight="900"
                    fill="#ffffff"
                  >
                    团
                  </text>
                </g>
              </g>
            )
          })}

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
            const isDragging = draggingId === id

            const groupedDots = (entry?.groupedWith ?? [])
              .filter((targetId) => analysis.activeIds.includes(targetId))
              .slice(0, 4)

            const identityBox = computeIdentityBadgeBox(id, pos, meta, analysis, positions)
            const labelBox = showLabelsOnCanvas
              ? computeLabelBox(id, pos, entry, analysis, positions, identityBox)
              : null

            const isKnife = !isDeadNow && Boolean(meta?.hasKnife)

            return (
              <g
                key={`balloon-${id}`}
                transform={`translate(${pos.x}, ${pos.y})`}
                className={round.frozen ? 'cursor-pointer' : isDragging ? 'cursor-grabbing' : 'cursor-grab'}
                onPointerEnter={() => setHoveredId(id)}
                onPointerLeave={() => setHoveredId((curr) => (curr === id ? null : curr))}
                onPointerDown={(e) => handlePointerDown(e, id)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                role="button"
                aria-label={`${id}号玩家${isDeadNow ? '（本轮出局）' : soloLevel === 'pure_solo' ? '（单走）' : soloLevel === 'suspect_solo' ? '（孤证）' : '（已互认抱团）'}${isKnife ? '（带刀）' : ''}`}
              >
                {/* Solo warning dashed halo */}
                {!isDeadNow && soloLevel === 'pure_solo' && (
                  <circle
                    r={BALLOON_RADIUS + 6}
                    fill="rgba(239,68,68,0.05)"
                    stroke="#ef4444"
                    strokeWidth="2"
                    strokeDasharray="5 4"
                  />
                )}
                {!isDeadNow && soloLevel === 'suspect_solo' && (
                  <circle
                    r={BALLOON_RADIUS + 6}
                    fill="rgba(245,158,11,0.06)"
                    stroke="#f59e0b"
                    strokeWidth="2"
                    strokeDasharray="4 4"
                  />
                )}

                {/* Selected ring */}
                {isSelected && (
                  <circle
                    r={BALLOON_RADIUS + 9}
                    fill="none"
                    stroke="#0f172a"
                    strokeWidth="2.5"
                  />
                )}

                {/* Main balloon body */}
                <circle
                  r={BALLOON_RADIUS}
                  fill={isDeadNow ? '#94a3b8' : color.bg}
                  stroke="#ffffff"
                  strokeWidth="3"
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
                  y={groupedDots.length > 0 ? -2.5 : 0}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="19"
                  fontWeight="900"
                  fill={isDeadNow ? '#f8fafc' : color.text}
                >
                  {id}
                </text>

                {/* Outgoing grouped partner dots */}
                {groupedDots.length > 0 && (
                  <g transform="translate(0, 14)">
                    {groupedDots.map((targetId, idx) => {
                      const dotSpacing = 8
                      const startX = -((groupedDots.length - 1) * dotSpacing) / 2
                      return (
                        <circle
                          key={`dot-${id}-${targetId}`}
                          cx={startX + idx * dotSpacing}
                          cy={0}
                          r={3.2}
                          fill={getPlayerColor(targetId).bg}
                          stroke="#ffffff"
                          strokeWidth="1.1"
                        />
                      )
                    })}
                  </g>
                )}

                {/* Corner status badge: eliminated or knife carrier */}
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
                  <g transform={`translate(${BALLOON_RADIUS - 2}, ${-BALLOON_RADIUS + 2})`}>
                    <title>已标记带刀</title>
                    <rect
                      x={-21}
                      y={-9.5}
                      width={42}
                      height={19}
                      rx={9.5}
                      fill="#dc2626"
                      stroke="#ffffff"
                      strokeWidth="1.6"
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
                  </g>
                ) : null}

                {/* Alignment tiny dot on top-left when guessed */}
                {meta?.alignment && meta.alignment !== 'unknown' && (
                  <circle
                    cx={-BALLOON_RADIUS + 5}
                    cy={-BALLOON_RADIUS + 5}
                    r={5.5}
                    fill={
                      meta.alignment === 'goose'
                        ? '#10b981'
                        : meta.alignment === 'duck'
                          ? '#dc2626'
                          : '#f59e0b'
                    }
                    stroke="#ffffff"
                    strokeWidth="1.8"
                  />
                )}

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
