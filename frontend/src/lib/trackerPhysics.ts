import type { BalloonPosition } from '../types/tracker.ts'
import type { MutualCluster, RoundAnalysis } from './trackerGraph.ts'

export const CANVAS_WIDTH = 1000
export const CANVAS_HEIGHT = 520
export const BALLOON_RADIUS = 27
export const CANVAS_PADDING = 42
export const ZONE_DIVIDER_X = 574
export const LEFT_ZONE_MIN_X = 12
export const LEFT_ZONE_MAX_X = 562
export const RIGHT_ZONE_MIN_X = 586
export const RIGHT_ZONE_MAX_X = 988
export const MUTUAL_ARROW_DIST = 118
export const MIN_MUTUAL_SEP = 92
export const LEFT_PANEL_TOP = 14
export const LEFT_PANEL_HEIGHT = CANVAS_HEIGHT - 28 // 492
export const LEFT_SPLIT_GAP = 10

export interface LeftPanelBounds {
  y: number
  height: number
}

export interface LeftZoneSplit {
  hasSplit: boolean
  soloIds: number[]
  suspectIds: number[]
  topPanel: LeftPanelBounds
  bottomPanel: LeftPanelBounds | null
}

export function partitionLeftZone(analysis: RoundAnalysis): {
  soloIds: number[]
  suspectIds: number[]
} {
  const soloIds: number[] = []
  const suspectIds: number[] = []
  for (const id of analysis.leftZoneIds) {
    if (analysis.soloByPlayer[id] === 'suspect_solo') {
      suspectIds.push(id)
    } else {
      soloIds.push(id)
    }
  }
  return { soloIds, suspectIds }
}

export function computeLeftZoneSplit(soloIds: number[], suspectIds: number[]): LeftZoneSplit {
  if (suspectIds.length === 0) {
    return {
      hasSplit: false,
      soloIds,
      suspectIds,
      topPanel: { y: LEFT_PANEL_TOP, height: LEFT_PANEL_HEIGHT },
      bottomPanel: null,
    }
  }

  const available = LEFT_PANEL_HEIGHT - LEFT_SPLIT_GAP // 482
  let topH: number

  if (soloIds.length === 0) {
    topH = 88
  } else {
    const soloRows = Math.max(1, Math.ceil(soloIds.length / 4))
    const suspectRows = Math.max(1, Math.ceil(suspectIds.length / 4))
    const rawTopH = Math.round(available * (soloRows / (soloRows + suspectRows)))
    const topMin = soloRows === 1 ? 142 : soloRows === 2 ? 234 : 322
    const botMin = suspectRows === 1 ? 142 : suspectRows === 2 ? 234 : 322

    if (topMin + botMin > available) {
      topH = Math.round(available * (topMin / (topMin + botMin)))
    } else {
      topH = Math.max(topMin, Math.min(available - botMin, rawTopH))
    }
  }

  const botH = available - topH
  return {
    hasSplit: true,
    soloIds,
    suspectIds,
    topPanel: { y: LEFT_PANEL_TOP, height: topH },
    bottomPanel: { y: LEFT_PANEL_TOP + topH + LEFT_SPLIT_GAP, height: botH },
  }
}

function layoutIdsInPanel(playerIds: number[], panel: LeftPanelBounds, isCompact: boolean): Record<number, BalloonPosition> {
  const positions: Record<number, BalloonPosition> = {}
  const sorted = playerIds.slice().sort((a, b) => a - b)
  const count = sorted.length
  if (count === 0) return positions

  const cols =
    count <= 3
      ? count
      : count === 4
        ? isCompact
          ? 4
          : 2
        : count <= 6
          ? 3
          : isCompact && count >= 13
            ? 5
            : 4
  const leftMidX = (LEFT_ZONE_MIN_X + LEFT_ZONE_MAX_X) / 2 // 287
  const colPitch = cols === 5 ? 106 : 138
  const rows = Math.ceil(count / cols)

  const headerReserve = isCompact ? 38 : 44
  const startY = panel.y + headerReserve + (isCompact ? 38 : 36)
  const endY = panel.y + panel.height - (isCompact ? 46 : 64)
  const safeSpan = Math.max(0, endY - startY)
  const maxRowStep = isCompact ? 104 : 120
  const rowStep = rows <= 1 ? 0 : Math.min(maxRowStep, safeSpan / (rows - 1))
  const totalHeight = rowStep * (rows - 1)
  const originY =
    rows === 1
      ? panel.y + headerReserve + (panel.height - headerReserve) / 2 - (isCompact ? 2 : 6)
      : startY + (safeSpan - totalHeight) / 2

  sorted.forEach((id, idx) => {
    const row = Math.floor(idx / cols)
    const col = idx % cols
    const rowCount = row === rows - 1 ? count - row * cols : cols
    const x = leftMidX + (col - (rowCount - 1) / 2) * colPitch
    const y = originY + row * rowStep
    positions[id] = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, pinned: false }
  })

  return positions
}

function layoutLeftZone(playerIds: number[]): Record<number, BalloonPosition> {
  return layoutIdsInPanel(playerIds, { y: LEFT_PANEL_TOP, height: LEFT_PANEL_HEIGHT }, false)
}

export function computeInitialCirclePositions(playerIds: number[]): Record<number, BalloonPosition> {
  return layoutLeftZone(playerIds)
}

interface ClusterSlot {
  cx: number
  cy: number
  compact: boolean
}

function getClusterSlots(clusterCount: number): ClusterSlot[] {
  const midX = (RIGHT_ZONE_MIN_X + RIGHT_ZONE_MAX_X) / 2 // 787
  if (clusterCount <= 1) {
    return [{ cx: midX, cy: 282, compact: false }]
  }
  if (clusterCount === 2) {
    return [
      { cx: midX, cy: 168, compact: false },
      { cx: midX, cy: 384, compact: false },
    ]
  }
  if (clusterCount === 3) {
    return [
      { cx: midX, cy: 168, compact: false },
      { cx: 688, cy: 388, compact: true },
      { cx: 886, cy: 388, compact: true },
    ]
  }
  if (clusterCount === 4) {
    return [
      { cx: 688, cy: 172, compact: true },
      { cx: 886, cy: 172, compact: true },
      { cx: 688, cy: 386, compact: true },
      { cx: 886, cy: 386, compact: true },
    ]
  }
  if (clusterCount <= 6) {
    const xs = [688, 886]
    const ys = [132, 278, 424]
    const slots: ClusterSlot[] = []
    for (let i = 0; i < clusterCount; i += 1) {
      if (clusterCount === 5 && i === 4) {
        slots.push({ cx: midX, cy: 424, compact: false })
      } else {
        slots.push({ cx: xs[i % 2], cy: ys[Math.floor(i / 2)], compact: true })
      }
    }
    return slots
  }
  const xs = [688, 886]
  const ys = [110, 224, 338, 452]
  const slots: ClusterSlot[] = []
  for (let i = 0; i < clusterCount; i += 1) {
    if (clusterCount === 7 && i === 6) {
      slots.push({ cx: midX, cy: 452, compact: false })
    } else {
      slots.push({ cx: xs[i % 2], cy: ys[Math.floor(i / 2)], compact: true })
    }
  }
  return slots
}

function layoutCluster(
  cluster: MutualCluster,
  slot: ClusterSlot,
  analysis: RoundAnalysis,
  clusterCount: number,
): Record<number, BalloonPosition> {
  const out: Record<number, BalloonPosition> = {}
  const members = cluster.memberIds
  const { cx, cy } = slot

  if (members.length === 2) {
    const dist = slot.compact ? 94 : clusterCount === 1 ? 124 : 116
    const half = dist / 2
    out[members[0]] = { x: cx - half, y: cy, pinned: false }
    out[members[1]] = { x: cx + half, y: cy, pinned: false }
    return out
  }

  if (members.length === 3) {
    if (cluster.isCompleteClique) {
      if (!slot.compact && clusterCount === 1) {
        // side = 124px equilateral triangle
        out[members[0]] = { x: cx, y: cy - 72, pinned: false }
        out[members[1]] = { x: cx - 62, y: cy + 36, pinned: false }
        out[members[2]] = { x: cx + 62, y: cy + 36, pinned: false }
      } else if (!slot.compact) {
        // side = 104px
        out[members[0]] = { x: cx, y: cy - 54, pinned: false }
        out[members[1]] = { x: cx - 52, y: cy + 34, pinned: false }
        out[members[2]] = { x: cx + 52, y: cy + 34, pinned: false }
      } else {
        // side = 94px compact
        out[members[0]] = { x: cx, y: cy - 48, pinned: false }
        out[members[1]] = { x: cx - 47, y: cy + 32, pinned: false }
        out[members[2]] = { x: cx + 47, y: cy + 32, pinned: false }
      }
      return out
    }
    // Chain A <-> Hub <-> C spaced clearly for thick bidirectional arrows
    let hub = members[0]
    let maxDeg = -1
    for (const m of members) {
      const deg = analysis.mutualPartners[m]?.length ?? 0
      if (deg > maxDeg) {
        maxDeg = deg
        hub = m
      }
    }
    const wings = members.filter((m) => m !== hub)
    if (!slot.compact && clusterCount === 1) {
      out[hub] = { x: cx, y: cy - 50, pinned: false }
      out[wings[0]] = { x: cx - 92, y: cy + 34, pinned: false }
      out[wings[1]] = { x: cx + 92, y: cy + 34, pinned: false }
    } else if (!slot.compact) {
      out[hub] = { x: cx, y: cy - 44, pinned: false }
      out[wings[0]] = { x: cx - 76, y: cy + 34, pinned: false }
      out[wings[1]] = { x: cx + 76, y: cy + 34, pinned: false }
    } else {
      out[hub] = { x: cx, y: cy - 44, pinned: false }
      out[wings[0]] = { x: cx - 48, y: cy + 34, pinned: false }
      out[wings[1]] = { x: cx + 48, y: cy + 34, pinned: false }
    }
    return out
  }

  // 4+ member cluster: spaced ring then synchronous relaxation
  const memberSet = new Set(members)
  const edges = analysis.mutualGroups.filter((e) => memberSet.has(e.a) && memberSet.has(e.b))
  const r = slot.compact
    ? 58
    : clusterCount === 1
      ? Math.max(76, Math.min(96, members.length * 18))
      : 66
  const minSep = slot.compact ? 84 : MIN_MUTUAL_SEP
  members.forEach((id, idx) => {
    const angle = -Math.PI / 2 + (idx * Math.PI * 2) / members.length
    out[id] = {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
      pinned: false,
    }
  })

  for (let step = 0; step < 50; step += 1) {
    const forces: Record<number, { fx: number; fy: number }> = {}
    for (const id of members) forces[id] = { fx: 0, fy: 0 }

    for (let i = 0; i < members.length; i += 1) {
      for (let j = i + 1; j < members.length; j += 1) {
        const a = members[i]
        const b = members[j]
        const dx = out[b].x - out[a].x
        const dy = out[b].y - out[a].y
        const dist = Math.hypot(dx, dy) || 0.1
        if (dist < minSep) {
          const push = (minSep - dist) * 0.5
          const nx = dx / dist
          const ny = dy / dist
          forces[a].fx -= nx * push
          forces[a].fy -= ny * push
          forces[b].fx += nx * push
          forces[b].fy += ny * push
        }
      }
    }

    for (const edge of edges) {
      const dx = out[edge.b].x - out[edge.a].x
      const dy = out[edge.b].y - out[edge.a].y
      const dist = Math.hypot(dx, dy) || 0.1
      const targetDist = slot.compact ? Math.min(94, edge.targetDistance) : edge.targetDistance
      const pull = (dist - targetDist) * (0.18 + edge.overlapStrength * 0.1)
      const nx = dx / dist
      const ny = dy / dist
      forces[edge.a].fx += nx * pull
      forces[edge.a].fy += ny * pull
      forces[edge.b].fx -= nx * pull
      forces[edge.b].fy -= ny * pull
    }

    for (const id of members) {
      forces[id].fx += (cx - out[id].x) * 0.04
      forces[id].fy += (cy - out[id].y) * 0.04
    }

    for (const id of members) {
      out[id].x = Math.max(
        RIGHT_ZONE_MIN_X + BALLOON_RADIUS + 16,
        Math.min(RIGHT_ZONE_MAX_X - BALLOON_RADIUS - 16, out[id].x + forces[id].fx * 0.6),
      )
      out[id].y = Math.max(
        96,
        Math.min(CANVAS_HEIGHT - 50, out[id].y + forces[id].fy * 0.6),
      )
    }
  }

  for (const id of members) {
    out[id].x = Math.round(out[id].x * 10) / 10
    out[id].y = Math.round(out[id].y * 10) / 10
  }

  return out
}

export function computeTwoZoneLayout(
  analysis: RoundAnalysis,
  existingPositions?: Record<number, BalloonPosition>,
  ignorePinned = false,
): Record<number, BalloonPosition> {
  const target: Record<number, BalloonPosition> = {}

  const { soloIds, suspectIds } = partitionLeftZone(analysis)
  const leftSplit = computeLeftZoneSplit(soloIds, suspectIds)
  if (leftSplit.hasSplit && leftSplit.bottomPanel) {
    Object.assign(target, layoutIdsInPanel(leftSplit.soloIds, leftSplit.topPanel, true))
    Object.assign(target, layoutIdsInPanel(leftSplit.suspectIds, leftSplit.bottomPanel, true))
  } else {
    Object.assign(target, layoutLeftZone(analysis.leftZoneIds))
  }

  const clusterCount = analysis.mutualClusters.length
  const slots = getClusterSlots(clusterCount)
  analysis.mutualClusters.forEach((cluster, idx) => {
    const slot = slots[idx] ?? { cx: 787, cy: 282, compact: false }
    const clusterPositions = layoutCluster(cluster, slot, analysis, clusterCount)
    Object.assign(target, clusterPositions)
  })

  if (!ignorePinned && existingPositions) {
    for (const id of analysis.activeIds) {
      const prev = existingPositions[id]
      if (prev?.pinned && target[id]) {
        target[id] = { ...prev }
      }
    }
  }

  return target
}

export function interpolatePositions(
  current: Record<number, BalloonPosition>,
  target: Record<number, BalloonPosition>,
  ids: number[],
  alpha = 0.24,
): { nextPositions: Record<number, BalloonPosition>; maxDelta: number } {
  const nextPositions: Record<number, BalloonPosition> = { ...current }
  let maxDelta = 0

  for (const id of ids) {
    const t = target[id]
    if (!t) continue
    const c = current[id]
    if (!c) {
      nextPositions[id] = { ...t }
      maxDelta = Math.max(maxDelta, 10)
      continue
    }
    if (t.pinned) {
      nextPositions[id] = { ...t }
      continue
    }
    const dx = t.x - c.x
    const dy = t.y - c.y
    const dist = Math.hypot(dx, dy)
    if (dist < 0.4) {
      nextPositions[id] = { x: t.x, y: t.y, pinned: t.pinned }
    } else {
      nextPositions[id] = {
        x: c.x + dx * alpha,
        y: c.y + dy * alpha,
        pinned: t.pinned,
      }
      maxDelta = Math.max(maxDelta, dist)
    }
  }

  return { nextPositions, maxDelta }
}
