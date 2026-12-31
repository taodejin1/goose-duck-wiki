import type { SoloLevel, TrackerRound, TrackerState } from '../types/tracker.ts'

export interface MutualGroupEdge {
  a: number
  b: number
  sharedMutualCount: number
  jaccard: number
  overlapStrength: number
  targetDistance: number
}

export interface MutualCluster {
  index: number
  memberIds: number[]
  isCompleteClique: boolean
  edgeCount: number
  hasOneWay: boolean
}

export interface OneWayGroupEdge {
  from: number
  to: number
  isContradiction: boolean
}

export interface MeetEdge {
  a: number
  b: number
  from: number
  to: number
  mutual: boolean
}

export interface ContradictionItem {
  from: number
  to: number
  message: string
}

export interface RoundAnalysis {
  activeIds: number[]
  leftZoneIds: number[]
  rightZoneIds: number[]
  eliminatedBeforeRound: number[]
  eliminatedThisRound: Set<number>
  mutualGroups: MutualGroupEdge[]
  mutualClusters: MutualCluster[]
  oneWayGroups: OneWayGroupEdge[]
  meetEdges: MeetEdge[]
  soloByPlayer: Record<number, SoloLevel>
  consecutiveSoloByPlayer: Record<number, number>
  pureSoloIds: number[]
  suspectSoloIds: number[]
  contradictions: ContradictionItem[]
  mutualPartners: Record<number, number[]>
  hasAnyRecord: boolean
}

function getEntryHasSpoken(
  entry: { hasSpoken: boolean; groupedWith: number[]; note: string } | undefined,
): boolean {
  if (!entry) return false
  return (
    entry.hasSpoken ||
    entry.groupedWith.length > 0 ||
    entry.note.trim().length > 0
  )
}

function getRoundActiveIds(state: TrackerState, round: TrackerRound): number[] {
  const ids: number[] = []
  for (let i = 1; i <= state.playerCount; i += 1) {
    const meta = state.playersMeta[i]
    const eliminatedRound = meta?.eliminatedRound ?? null
    if (eliminatedRound === null || eliminatedRound >= round.roundNumber) {
      ids.push(i)
    }
  }
  return ids
}

function computeSoloLevelsForRound(state: TrackerState, round: TrackerRound): Record<number, SoloLevel> {
  const activeIds = getRoundActiveIds(state, round)
  const activeSet = new Set(activeIds)
  const levels: Record<number, SoloLevel> = {}

  const hasMutual = new Set<number>()
  const hasAnyRelation = new Set<number>()

  for (const a of activeIds) {
    const entryA = round.entries[a]
    if (!entryA) continue
    for (const b of entryA.groupedWith) {
      if (!activeSet.has(b) || b === a) continue
      hasAnyRelation.add(a)
      hasAnyRelation.add(b)
      const entryB = round.entries[b]
      if (entryB?.groupedWith.includes(a)) {
        hasMutual.add(a)
        hasMutual.add(b)
      }
    }
  }

  for (const id of activeIds) {
    const meta = state.playersMeta[id]
    if (meta?.eliminatedRound === round.roundNumber) {
      levels[id] = 'none'
    } else if (hasMutual.has(id)) {
      levels[id] = 'none'
    } else if (!hasAnyRelation.has(id)) {
      levels[id] = 'pure_solo'
    } else {
      levels[id] = 'suspect_solo'
    }
  }

  return levels
}

export function analyzeRound(state: TrackerState, roundIndex: number): RoundAnalysis {
  const round = state.rounds[roundIndex] ?? state.rounds[state.rounds.length - 1]
  const activeIds = getRoundActiveIds(state, round)
  const activeSet = new Set(activeIds)

  const eliminatedBeforeRound: number[] = []
  const eliminatedThisRound = new Set<number>()
  for (let i = 1; i <= state.playerCount; i += 1) {
    const elimRound = state.playersMeta[i]?.eliminatedRound ?? null
    if (elimRound !== null && elimRound < round.roundNumber) {
      eliminatedBeforeRound.push(i)
    } else if (elimRound === round.roundNumber) {
      eliminatedThisRound.add(i)
    }
  }

  const mutualPartners: Record<number, number[]> = {}
  const mutualSets: Record<number, Set<number>> = {}
  for (const id of activeIds) {
    mutualPartners[id] = []
    mutualSets[id] = new Set()
  }

  const mutualPairs: Array<[number, number]> = []
  const oneWayGroups: OneWayGroupEdge[] = []
  const contradictions: ContradictionItem[] = []
  let hasAnyRecord = false

  for (const a of activeIds) {
    const entryA = round.entries[a]
    if (getEntryHasSpoken(entryA)) {
      hasAnyRecord = true
    }
    if (!entryA) continue

    for (const b of entryA.groupedWith) {
      if (!activeSet.has(b) || b === a) continue
      const entryB = round.entries[b]
      const isMutual = Boolean(entryB?.groupedWith.includes(a))
      if (isMutual) {
        if (a < b) {
          mutualPairs.push([a, b])
        }
        mutualSets[a].add(b)
      } else {
        const targetSpoken = getEntryHasSpoken(entryB)
        const targetDeadNow = eliminatedThisRound.has(b)
        const isContradiction = targetSpoken && !targetDeadNow
        oneWayGroups.push({ from: a, to: b, isContradiction })
        if (isContradiction) {
          contradictions.push({
            from: a,
            to: b,
            message: `${a}号保${b}号，但${b}号未互保`,
          })
        }
      }
    }
  }

  for (const id of activeIds) {
    mutualPartners[id] = Array.from(mutualSets[id]).sort((x, y) => x - y)
  }

  const mutualGroups: MutualGroupEdge[] = mutualPairs.map(([a, b]) => {
    let sharedMutualCount = 0
    for (const other of mutualSets[a]) {
      if (other !== b && mutualSets[b].has(other)) {
        sharedMutualCount += 1
      }
    }

    const groupSetA = new Set<number>([
      a,
      ...(round.entries[a]?.groupedWith ?? []).filter((id) => activeSet.has(id)),
    ])
    const groupSetB = new Set<number>([
      b,
      ...(round.entries[b]?.groupedWith ?? []).filter((id) => activeSet.has(id)),
    ])
    let intersection = 0
    for (const id of groupSetA) {
      if (groupSetB.has(id)) intersection += 1
    }
    const union = groupSetA.size + groupSetB.size - intersection
    const jaccard = union > 0 ? intersection / union : 0

    const overlapStrength = Math.min(1, 0.6 * jaccard + 0.4 * Math.min(1, sharedMutualCount / 2))
    // Matches BALLOON_RADIUS = 27 -> generous 126px..138px spacing for "双向保护" pill
    const targetDistance = Math.round(138 - overlapStrength * 12)

    return {
      a,
      b,
      sharedMutualCount,
      jaccard,
      overlapStrength,
      targetDistance,
    }
  })

  // Build undirected adjacency from ALL protection edges (mutual + one-way)
  // so every protected/protecting player enters the single Right "保护区"
  const protectAdj: Record<number, Set<number>> = {}
  for (const id of activeIds) {
    protectAdj[id] = new Set()
  }
  for (const edge of mutualGroups) {
    protectAdj[edge.a].add(edge.b)
    protectAdj[edge.b].add(edge.a)
  }
  for (const edge of oneWayGroups) {
    protectAdj[edge.from].add(edge.to)
    protectAdj[edge.to].add(edge.from)
  }

  const visited = new Set<number>()
  const rawClusters: Array<{
    memberIds: number[]
    isCompleteClique: boolean
    edgeCount: number
    hasOneWay: boolean
  }> = []
  const rightZoneSet = new Set<number>()

  for (const id of activeIds) {
    if (visited.has(id) || protectAdj[id].size === 0) continue
    const queue = [id]
    const component: number[] = []
    visited.add(id)
    while (queue.length > 0) {
      const curr = queue.shift()!
      component.push(curr)
      rightZoneSet.add(curr)
      for (const next of protectAdj[curr]) {
        if (!visited.has(next)) {
          visited.add(next)
          queue.push(next)
        }
      }
    }
    component.sort((a, b) => a - b)
    const compSet = new Set(component)
    let mutualEdgeCount = 0
    for (const edge of mutualGroups) {
      if (compSet.has(edge.a) && compSet.has(edge.b)) {
        mutualEdgeCount += 1
      }
    }
    const hasOneWay = oneWayGroups.some(
      (edge) => compSet.has(edge.from) && compSet.has(edge.to),
    )
    const n = component.length
    const isCompleteClique = !hasOneWay && mutualEdgeCount === (n * (n - 1)) / 2
    rawClusters.push({
      memberIds: component,
      isCompleteClique,
      edgeCount: mutualEdgeCount,
      hasOneWay,
    })
  }

  rawClusters.sort((c1, c2) => {
    if (c2.memberIds.length !== c1.memberIds.length) {
      return c2.memberIds.length - c1.memberIds.length
    }
    return c1.memberIds[0] - c2.memberIds[0]
  })

  const mutualClusters: MutualCluster[] = rawClusters.map((c, idx) => ({
    index: idx + 1,
    memberIds: c.memberIds,
    isCompleteClique: c.isCompleteClique,
    edgeCount: c.edgeCount,
    hasOneWay: c.hasOneWay,
  }))

  const rightZoneIds = activeIds.filter((id) => rightZoneSet.has(id))
  const leftZoneIds = activeIds.filter((id) => !rightZoneSet.has(id))

  const meetEdges: MeetEdge[] = []
  const seenMeet = new Set<string>()
  for (const a of activeIds) {
    const entryA = round.entries[a]
    if (!entryA) continue
    for (const b of entryA.metWith) {
      if (!activeSet.has(b) || b === a) continue
      const low = Math.min(a, b)
      const high = Math.max(a, b)
      const key = `${low}-${high}`
      if (seenMeet.has(key)) continue
      seenMeet.add(key)
      const mutual = Boolean(round.entries[b]?.metWith.includes(a))
      meetEdges.push({ a: low, b: high, from: a, to: b, mutual })
    }
  }

  const soloByPlayer = computeSoloLevelsForRound(state, round)
  const consecutiveSoloByPlayer: Record<number, number> = {}
  const historicalLevels: Array<Record<number, SoloLevel>> = []
  for (let idx = 0; idx <= roundIndex; idx += 1) {
    historicalLevels.push(computeSoloLevelsForRound(state, state.rounds[idx]))
  }

  for (const id of activeIds) {
    let streak = 0
    for (let idx = roundIndex; idx >= 0; idx -= 1) {
      const level = historicalLevels[idx]?.[id]
      if (level && level !== 'none') {
        streak += 1
      } else {
        break
      }
    }
    consecutiveSoloByPlayer[id] = streak
  }

  const pureSoloIds = activeIds.filter((id) => soloByPlayer[id] === 'pure_solo')
  const suspectSoloIds = activeIds.filter((id) => soloByPlayer[id] === 'suspect_solo')

  return {
    activeIds,
    leftZoneIds,
    rightZoneIds,
    eliminatedBeforeRound,
    eliminatedThisRound,
    mutualGroups,
    mutualClusters,
    oneWayGroups,
    meetEdges,
    soloByPlayer,
    consecutiveSoloByPlayer,
    pureSoloIds,
    suspectSoloIds,
    contradictions,
    mutualPartners,
    hasAnyRecord,
  }
}
