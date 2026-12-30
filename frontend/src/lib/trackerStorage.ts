import {
  PLAYER_COUNTS,
  type BalloonPosition,
  type PlayerCount,
  type PlayerMeta,
  type PlayerRoundEntry,
  type SuspectAlignment,
  type TrackerRound,
  type TrackerState,
} from '../types/tracker.ts'
import { computeInitialCirclePositions } from './trackerPhysics.ts'

export const TRACKER_STORAGE_KEY = 'ggd_match_tracker_v1'

function buildEmptyEntries(playerIds: number[]): Record<number, PlayerRoundEntry> {
  const entries: Record<number, PlayerRoundEntry> = {}
  for (const id of playerIds) {
    entries[id] = {
      playerId: id,
      groupedWith: [],
      metWith: [],
      note: '',
      hasSpoken: false,
    }
  }
  return entries
}

function buildInitialPlayersMeta(playerCount: PlayerCount): Record<number, PlayerMeta> {
  const meta: Record<number, PlayerMeta> = {}
  for (let i = 1; i <= playerCount; i += 1) {
    meta[i] = {
      playerId: i,
      status: 'alive',
      eliminatedRound: null,
      alignment: 'unknown',
      claimedRoleSlug: '',
      claimedRoleName: '',
      hasKnife: false,
    }
  }
  return meta
}

export function createFreshState(playerCount: PlayerCount): TrackerState {
  const ids = Array.from({ length: playerCount }, (_, idx) => idx + 1)
  return {
    playerCount,
    activeRoundIndex: 0,
    rounds: [
      {
        roundNumber: 1,
        frozen: false,
        entries: buildEmptyEntries(ids),
        positions: computeInitialCirclePositions(ids),
      },
    ],
    playersMeta: buildInitialPlayersMeta(playerCount),
    showMeetLines: true,
    showLabelsOnCanvas: true,
  }
}

export function loadTrackerState(): TrackerState {
  try {
    const raw = window.localStorage.getItem(TRACKER_STORAGE_KEY)
    if (!raw) return createFreshState(10)
    const parsed = JSON.parse(raw) as Partial<TrackerState>
    if (
      !parsed ||
      typeof parsed.playerCount !== 'number' ||
      !PLAYER_COUNTS.includes(parsed.playerCount as PlayerCount) ||
      !Array.isArray(parsed.rounds) ||
      parsed.rounds.length === 0 ||
      !parsed.playersMeta
    ) {
      return createFreshState(10)
    }
    const clampedIndex = Math.max(0, Math.min(parsed.rounds.length - 1, parsed.activeRoundIndex ?? 0))
    return {
      playerCount: parsed.playerCount as PlayerCount,
      activeRoundIndex: clampedIndex,
      rounds: parsed.rounds,
      playersMeta: parsed.playersMeta,
      showMeetLines: parsed.showMeetLines ?? true,
      showLabelsOnCanvas: parsed.showLabelsOnCanvas ?? true,
    }
  } catch {
    return createFreshState(10)
  }
}

export function saveTrackerState(state: TrackerState): void {
  try {
    window.localStorage.setItem(TRACKER_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // ignore quota/private mode errors
  }
}

function updateActiveRound(
  state: TrackerState,
  updater: (round: TrackerRound) => TrackerRound,
): TrackerState {
  const idx = state.activeRoundIndex
  const round = state.rounds[idx]
  if (!round || round.frozen) return state
  const nextRounds = state.rounds.slice()
  nextRounds[idx] = updater(round)
  return { ...state, rounds: nextRounds }
}

function ensureEntry(round: TrackerRound, playerId: number): PlayerRoundEntry {
  return (
    round.entries[playerId] ?? {
      playerId,
      groupedWith: [],
      metWith: [],
      note: '',
      hasSpoken: false,
    }
  )
}

export function toggleGroupedWith(state: TrackerState, playerId: number, targetId: number): TrackerState {
  if (playerId === targetId) return state
  return updateActiveRound(state, (round) => {
    const entry = ensureEntry(round, playerId)
    const exists = entry.groupedWith.includes(targetId)
    const nextGrouped = exists
      ? entry.groupedWith.filter((id) => id !== targetId)
      : [...entry.groupedWith, targetId].sort((a, b) => a - b)
    const nextMet = exists ? entry.metWith : entry.metWith.filter((id) => id !== targetId)
    return {
      ...round,
      entries: {
        ...round.entries,
        [playerId]: {
          ...entry,
          groupedWith: nextGrouped,
          metWith: nextMet,
          hasSpoken: true,
        },
      },
    }
  })
}

export function syncBidirectionalGroup(state: TrackerState, playerId: number, targetId: number): TrackerState {
  if (playerId === targetId) return state
  return updateActiveRound(state, (round) => {
    const entryA = ensureEntry(round, playerId)
    const entryB = ensureEntry(round, targetId)
    const addUnique = (arr: number[], val: number) =>
      arr.includes(val) ? arr : [...arr, val].sort((a, b) => a - b)

    return {
      ...round,
      entries: {
        ...round.entries,
        [playerId]: {
          ...entryA,
          groupedWith: addUnique(entryA.groupedWith, targetId),
          metWith: entryA.metWith.filter((id) => id !== targetId),
          hasSpoken: true,
        },
        [targetId]: {
          ...entryB,
          groupedWith: addUnique(entryB.groupedWith, playerId),
          metWith: entryB.metWith.filter((id) => id !== playerId),
          hasSpoken: true,
        },
      },
    }
  })
}

export function toggleMetWith(state: TrackerState, playerId: number, targetId: number): TrackerState {
  if (playerId === targetId) return state
  return updateActiveRound(state, (round) => {
    const entry = ensureEntry(round, playerId)
    const exists = entry.metWith.includes(targetId)
    const nextMet = exists
      ? entry.metWith.filter((id) => id !== targetId)
      : [...entry.metWith, targetId].sort((a, b) => a - b)
    const nextGrouped = exists ? entry.groupedWith : entry.groupedWith.filter((id) => id !== targetId)
    return {
      ...round,
      entries: {
        ...round.entries,
        [playerId]: {
          ...entry,
          metWith: nextMet,
          groupedWith: nextGrouped,
          hasSpoken: true,
        },
      },
    }
  })
}

export function updatePlayerNote(state: TrackerState, playerId: number, note: string): TrackerState {
  return updateActiveRound(state, (round) => {
    const entry = ensureEntry(round, playerId)
    return {
      ...round,
      entries: {
        ...round.entries,
        [playerId]: {
          ...entry,
          note,
          hasSpoken: entry.hasSpoken || note.trim().length > 0,
        },
      },
    }
  })
}

export function togglePlayerSpoken(state: TrackerState, playerId: number): TrackerState {
  return updateActiveRound(state, (round) => {
    const entry = ensureEntry(round, playerId)
    return {
      ...round,
      entries: {
        ...round.entries,
        [playerId]: {
          ...entry,
          hasSpoken: !entry.hasSpoken,
        },
      },
    }
  })
}

export function togglePlayerEliminated(state: TrackerState, playerId: number): TrackerState {
  const currentRound = state.rounds[state.activeRoundIndex]
  if (!currentRound) return state
  const meta = state.playersMeta[playerId]
  if (!meta) return state

  const isCurrentlyDead = meta.status === 'dead'
  const nextMeta: PlayerMeta = isCurrentlyDead
    ? { ...meta, status: 'alive', eliminatedRound: null }
    : { ...meta, status: 'dead', eliminatedRound: currentRound.roundNumber }

  // If reviving into the current round, ensure they have a position and entry.
  const nextRounds = state.rounds.map((r, idx) => {
    if (!isCurrentlyDead || idx !== state.activeRoundIndex) return r
    if (r.positions[playerId]) return r
    return {
      ...r,
      entries: r.entries[playerId]
        ? r.entries
        : {
            ...r.entries,
            [playerId]: { playerId, groupedWith: [], metWith: [], note: '', hasSpoken: false },
          },
      positions: {
        ...r.positions,
        [playerId]: { x: 287, y: 280, pinned: false },
      },
    }
  })

  return {
    ...state,
    rounds: nextRounds,
    playersMeta: {
      ...state.playersMeta,
      [playerId]: nextMeta,
    },
  }
}

export function updatePlayerIdentity(
  state: TrackerState,
  playerId: number,
  patch: {
    alignment?: SuspectAlignment
    claimedRoleSlug?: string
    claimedRoleName?: string
    hasKnife?: boolean
  },
): TrackerState {
  const meta = state.playersMeta[playerId]
  if (!meta) return state
  return {
    ...state,
    playersMeta: {
      ...state.playersMeta,
      [playerId]: {
        ...meta,
        ...patch,
      },
    },
  }
}

export function updateRoundPositions(
  state: TrackerState,
  roundIndex: number,
  positions: Record<number, BalloonPosition>,
): TrackerState {
  const round = state.rounds[roundIndex]
  if (!round) return state
  const nextRounds = state.rounds.slice()
  nextRounds[roundIndex] = { ...round, positions }
  return { ...state, rounds: nextRounds }
}

export function finishCurrentRound(state: TrackerState): TrackerState {
  const lastIdx = state.rounds.length - 1
  const currentRound = state.rounds[lastIdx]
  if (!currentRound || currentRound.frozen) return state

  const frozenRound: TrackerRound = {
    ...currentRound,
    frozen: true,
    frozenAt: new Date().toISOString(),
  }

  const nextRoundNumber = currentRound.roundNumber + 1
  const survivingIds: number[] = []
  for (let i = 1; i <= state.playerCount; i += 1) {
    const elim = state.playersMeta[i]?.eliminatedRound ?? null
    if (elim === null || elim >= nextRoundNumber) {
      survivingIds.push(i)
    }
  }

  const nextRound: TrackerRound = {
    roundNumber: nextRoundNumber,
    frozen: false,
    entries: buildEmptyEntries(survivingIds),
    positions: computeInitialCirclePositions(survivingIds),
  }

  const nextRounds = state.rounds.slice()
  nextRounds[lastIdx] = frozenRound
  nextRounds.push(nextRound)

  return {
    ...state,
    rounds: nextRounds,
    activeRoundIndex: nextRounds.length - 1,
  }
}

export function hasAnyMatchProgress(state: TrackerState): boolean {
  if (state.rounds.length > 1) return true
  const round = state.rounds[0]
  if (!round) return false
  for (const entry of Object.values(round.entries)) {
    if (
      entry.groupedWith.length > 0 ||
      entry.metWith.length > 0 ||
      entry.note.trim().length > 0 ||
      entry.hasSpoken
    ) {
      return true
    }
  }
  return Object.values(state.playersMeta).some(
    (m) =>
      m.status === 'dead' ||
      m.alignment !== 'unknown' ||
      m.claimedRoleSlug !== '' ||
      Boolean(m.hasKnife),
  )
}
