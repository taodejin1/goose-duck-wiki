import type { BalloonPosition } from '../types/tracker.ts'
import type { MutualCluster, RoundAnalysis } from './trackerGraph.ts'

export const CANVAS_WIDTH = 1000
export const CANVAS_HEIGHT = 580
export const BALLOON_RADIUS = 27
export const CANVAS_PADDING = 42
export const ZONE_DIVIDER_X = 450
export const LEFT_ZONE_MIN_X = 12
export const LEFT_ZONE_MAX_X = 438
export const RIGHT_ZONE_MIN_X = 462
export const RIGHT_ZONE_MAX_X = 988
export const SELF_PIN_X = RIGHT_ZONE_MAX_X - 66 // 922
export const SELF_PIN_Y = 76
export const MUTUAL_ARROW_DIST = 136
export const MIN_MUTUAL_SEP = 114
export const LEFT_PANEL_TOP = 10
export const LEFT_PANEL_HEIGHT = CANVAS_HEIGHT - 20 // 560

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

function layoutLeftZone(playerIds: number[]): Record<number, BalloonPosition> {
  const positions: Record<number, BalloonPosition> = {}
  const sorted = playerIds.slice().sort((a, b) => a - b)
  const count = sorted.length
  if (count === 0) return positions

  const cols = count <= 3 ? count : count === 4 ? 2 : count <= 9 ? 3 : 4
  const leftMidX = (LEFT_ZONE_MIN_X + LEFT_ZONE_MAX_X) / 2 // 225
  const colPitch = cols === 2 ? 128 : cols === 3 ? 120 : 94
  const rows = Math.ceil(count / cols)

  const headerReserve = 44
  const startY = LEFT_PANEL_TOP + headerReserve + 42
  const endY = LEFT_PANEL_TOP + LEFT_PANEL_HEIGHT - 62
  const safeSpan = Math.max(0, endY - startY)
  const maxRowStep = 120
  const rowStep = rows <= 1 ? 0 : Math.min(maxRowStep, safeSpan / (rows - 1))
  const totalHeight = rowStep * (rows - 1)
  const originY =
    rows === 1
      ? LEFT_PANEL_TOP + headerReserve + (LEFT_PANEL_HEIGHT - headerReserve) / 2 - 6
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

export function computeInitialCirclePositions(playerIds: number[]): Record<number, BalloonPosition> {
  return layoutLeftZone(playerIds)
}

interface ClusterSlot {
  cx: number
  cy: number
  compact: boolean
}

function getClusterSlots(clusterCount: number): ClusterSlot[] {
  const midX = (RIGHT_ZONE_MIN_X + RIGHT_ZONE_MAX_X) / 2 // 725
  const leftSlotX = 598
  const rightSlotX = 852
  if (clusterCount <= 1) {
    return [{ cx: midX, cy: 310, compact: false }]
  }
  if (clusterCount === 2) {
    return [
      { cx: midX, cy: 190, compact: false },
      { cx: midX, cy: 432, compact: false },
    ]
  }
  if (clusterCount === 3) {
    return [
      { cx: midX, cy: 190, compact: false },
      { cx: leftSlotX, cy: 436, compact: false },
      { cx: rightSlotX, cy: 436, compact: false },
    ]
  }
  if (clusterCount === 4) {
    return [
      { cx: leftSlotX, cy: 194, compact: true },
      { cx: rightSlotX, cy: 194, compact: true },
      { cx: leftSlotX, cy: 432, compact: true },
      { cx: rightSlotX, cy: 432, compact: true },
    ]
  }
  if (clusterCount <= 6) {
    const xs = [leftSlotX, rightSlotX]
    const ys = [148, 308, 468]
    const slots: ClusterSlot[] = []
    for (let i = 0; i < clusterCount; i += 1) {
      if (clusterCount === 5 && i === 4) {
        slots.push({ cx: midX, cy: 468, compact: false })
      } else {
        slots.push({ cx: xs[i % 2], cy: ys[Math.floor(i / 2)], compact: true })
      }
    }
    return slots
  }
  const xs = [leftSlotX, rightSlotX]
  const ys = [122, 248, 374, 500]
  const slots: ClusterSlot[] = []
  for (let i = 0; i < clusterCount; i += 1) {
    if (clusterCount === 7 && i === 6) {
      slots.push({ cx: midX, cy: 500, compact: false })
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
    const dist = slot.compact ? 118 : clusterCount === 1 ? 140 : 132
    const half = dist / 2
    out[members[0]] = { x: cx - half, y: cy, pinned: false }
    out[members[1]] = { x: cx + half, y: cy, pinned: false }
    return out
  }

  if (members.length === 3) {
    if (cluster.isCompleteClique) {
      if (!slot.compact && clusterCount === 1) {
        // side = 140px equilateral triangle
        out[members[0]] = { x: cx, y: cy - 80, pinned: false }
        out[members[1]] = { x: cx - 70, y: cy + 40, pinned: false }
        out[members[2]] = { x: cx + 70, y: cy + 40, pinned: false }
      } else if (!slot.compact) {
        // side = 122px
        out[members[0]] = { x: cx, y: cy - 60, pinned: false }
        out[members[1]] = { x: cx - 61, y: cy + 38, pinned: false }
        out[members[2]] = { x: cx + 61, y: cy + 38, pinned: false }
      } else {
        // side = 112px compact
        out[members[0]] = { x: cx, y: cy - 54, pinned: false }
        out[members[1]] = { x: cx - 56, y: cy + 34, pinned: false }
        out[members[2]] = { x: cx + 56, y: cy + 34, pinned: false }
      }
      return out
    }
    // Chain (mutual or one-way) centered on highest-degree hub
    const memberSet = new Set(members)
    const degree: Record<number, number> = {}
    for (const m of members) degree[m] = 0
    for (const e of analysis.mutualGroups) {
      if (memberSet.has(e.a) && memberSet.has(e.b)) {
        degree[e.a] += 1
        degree[e.b] += 1
      }
    }
    for (const e of analysis.oneWayGroups) {
      if (memberSet.has(e.from) && memberSet.has(e.to)) {
        degree[e.from] += 1
        degree[e.to] += 1
      }
    }
    let hub = members[0]
    let maxDeg = -1
    for (const m of members) {
      if (degree[m] > maxDeg) {
        maxDeg = degree[m]
        hub = m
      }
    }
    const wings = members.filter((m) => m !== hub)
    if (!slot.compact && clusterCount === 1) {
      out[hub] = { x: cx, y: cy - 56, pinned: false }
      out[wings[0]] = { x: cx - 102, y: cy + 38, pinned: false }
      out[wings[1]] = { x: cx + 102, y: cy + 38, pinned: false }
    } else if (!slot.compact) {
      out[hub] = { x: cx, y: cy - 48, pinned: false }
      out[wings[0]] = { x: cx - 84, y: cy + 36, pinned: false }
      out[wings[1]] = { x: cx + 84, y: cy + 36, pinned: false }
    } else {
      out[hub] = { x: cx, y: cy - 46, pinned: false }
      out[wings[0]] = { x: cx - 56, y: cy + 34, pinned: false }
      out[wings[1]] = { x: cx + 56, y: cy + 34, pinned: false }
    }
    return out
  }

  // 4+ member protection group: spaced ring then synchronous relaxation across BOTH mutual and one-way edges
  const memberSet = new Set(members)
  const springEdges: Array<{ a: number; b: number; targetDistance: number; weight: number }> = []
  for (const e of analysis.mutualGroups) {
    if (memberSet.has(e.a) && memberSet.has(e.b)) {
      springEdges.push({ a: e.a, b: e.b, targetDistance: e.targetDistance, weight: 0.22 })
    }
  }
  for (const e of analysis.oneWayGroups) {
    if (memberSet.has(e.from) && memberSet.has(e.to)) {
      springEdges.push({ a: e.from, b: e.to, targetDistance: 132, weight: 0.16 })
    }
  }
  const r = slot.compact
    ? 72
    : clusterCount === 1
      ? Math.max(92, Math.min(116, members.length * 24))
      : 82
  const minSep = slot.compact ? 102 : MIN_MUTUAL_SEP
  members.forEach((id, idx) => {
    const angle = -Math.PI / 2 + (idx * Math.PI * 2) / members.length
    out[id] = {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
      pinned: false,
    }
  })

  for (let step = 0; step < 60; step += 1) {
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
          const push = (minSep - dist) * 0.52
          const nx = dx / dist
          const ny = dy / dist
          forces[a].fx -= nx * push
          forces[a].fy -= ny * push
          forces[b].fx += nx * push
          forces[b].fy += ny * push
        }
      }
    }

    for (const edge of springEdges) {
      const dx = out[edge.b].x - out[edge.a].x
      const dy = out[edge.b].y - out[edge.a].y
      const dist = Math.hypot(dx, dy) || 0.1
      const targetDist = slot.compact ? Math.min(110, edge.targetDistance) : edge.targetDistance
      const pull = (dist - targetDist) * edge.weight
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
        RIGHT_ZONE_MIN_X + BALLOON_RADIUS + 20,
        Math.min(RIGHT_ZONE_MAX_X - BALLOON_RADIUS - 20, out[id].x + forces[id].fx * 0.6),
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
  selfPlayerId: number | null = null,
): Record<number, BalloonPosition> {
  const target: Record<number, BalloonPosition> = {}
  const activeSelfId =
    selfPlayerId !== null && analysis.activeIds.includes(selfPlayerId) ? selfPlayerId : null

  Object.assign(
    target,
    layoutLeftZone(analysis.leftZoneIds.filter((id) => id !== activeSelfId)),
  )

  const clusterCount = analysis.mutualClusters.length
  const slots = getClusterSlots(clusterCount)
  analysis.mutualClusters.forEach((cluster, idx) => {
    const slot = slots[idx] ?? { cx: 725, cy: 310, compact: false }
    const clusterPositions = layoutCluster(cluster, slot, analysis, clusterCount)
    Object.assign(target, clusterPositions)
  })

  if (activeSelfId !== null) {
    target[activeSelfId] = { x: SELF_PIN_X, y: SELF_PIN_Y, pinned: false }
  }

  if (!ignorePinned && existingPositions) {
    for (const id of analysis.activeIds) {
      if (id === activeSelfId) continue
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
