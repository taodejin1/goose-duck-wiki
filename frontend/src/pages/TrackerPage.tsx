import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CheckCircle2,
  Lock,
  RotateCcw,
  Skull,
} from 'lucide-react'
import type { Role } from '../types/role'
import { fetchRoles } from '../lib/api'
import {
  PLAYER_COUNTS,
  getPlayerColor,
  type BalloonPosition,
  type PlayerCount,
  type SuspectAlignment,
  type TrackerState,
} from '../types/tracker'
import { analyzeRound } from '../lib/trackerGraph'
import {
  computeTwoZoneLayout,
  interpolatePositions,
} from '../lib/trackerPhysics'
import {
  createFreshState,
  finishCurrentRound,
  hasAnyMatchProgress,
  loadTrackerState,
  saveTrackerState,
  toggleGroupedWith,
  togglePlayerEliminated,
  toggleSelfPlayer,
  updatePlayerIdentity,
  updatePlayerNote,
  updateRoundPositions,
} from '../lib/trackerStorage'
import { TrackerCanvas } from '../components/tracker/TrackerCanvas'
import { PlayerInspector } from '../components/tracker/PlayerInspector'

const MAX_UNDO_STEPS = 20

interface TrackerPageProps {
  onSuccess: (message: string) => void
  onError: (message: string) => void
}

export function TrackerPage({ onSuccess, onError }: TrackerPageProps) {
  const [state, setState] = useState<TrackerState>(() => loadTrackerState())
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(1)
  const [roles, setRoles] = useState<Role[]>([])
  const [pendingSwitchCount, setPendingSwitchCount] = useState<PlayerCount | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const stateRef = useRef<TrackerState>(state)
  stateRef.current = state
  const historyRef = useRef<TrackerState[]>([])
  const lastNoteUndoRef = useRef<{ playerId: number; time: number } | null>(null)

  const currentRound = state.rounds[state.activeRoundIndex] ?? state.rounds[state.rounds.length - 1]
  const analysis = useMemo(
    () => analyzeRound(state, state.activeRoundIndex),
    [state],
  )

  const [livePositions, setLivePositions] = useState<Record<number, BalloonPosition>>(
    () => currentRound.positions,
  )
  const positionsRef = useRef<Record<number, BalloonPosition>>(currentRound.positions)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    saveTrackerState(state)
  }, [state])

  useEffect(() => {
    fetchRoles({ faction: 'all', sort: 'rating_desc' })
      .then((res) => setRoles(res.items))
      .catch(() => undefined)
  }, [])

  // Sync rendered positions when switching rounds or resetting
  useEffect(() => {
    positionsRef.current = currentRound.positions
    setLivePositions(currentRound.positions)
  }, [state.activeRoundIndex, state.playerCount, currentRound.roundNumber])

  // Smoothly glide balloons into their Left/Right two-zone target slots whenever relationships change
  const layoutSignature = useMemo(() => {
    const mutual = analysis.mutualGroups.map((e) => `${e.a}-${e.b}`).join(',')
    const left = analysis.leftZoneIds.join(',')
    const pure = analysis.pureSoloIds.join(',')
    const suspect = analysis.suspectSoloIds.join(',')
    const clusters = analysis.mutualClusters.map((c) => c.memberIds.join('.')).join('|')
    return `${currentRound.roundNumber}|${state.selfPlayerId ?? ''}|${left}|${pure}|${suspect}|${clusters}|${mutual}`
  }, [currentRound.roundNumber, state.selfPlayerId, analysis])

  useEffect(() => {
    if (currentRound.frozen) return

    const targetPositions = computeTwoZoneLayout(
      analysis,
      positionsRef.current,
      false,
      state.selfPlayerId ?? null,
    )
    let frameCount = 0
    const maxFrames = 60

    const tick = () => {
      const { nextPositions, maxDelta } = interpolatePositions(
        positionsRef.current,
        targetPositions,
        analysis.activeIds,
        0.24,
      )
      positionsRef.current = nextPositions
      setLivePositions(nextPositions)
      frameCount += 1

      if (maxDelta >= 0.45 && frameCount < maxFrames) {
        rafRef.current = window.requestAnimationFrame(tick)
      } else {
        rafRef.current = null
        positionsRef.current = targetPositions
        setLivePositions(targetPositions)
        setState((prev) => {
          const r = prev.rounds[prev.activeRoundIndex]
          if (!r || r.frozen) return prev
          return updateRoundPositions(prev, prev.activeRoundIndex, targetPositions)
        })
      }
    }

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current)
    }
    rafRef.current = window.requestAnimationFrame(tick)

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [layoutSignature, currentRound.frozen])

  // Ensure selected player remains valid in current round
  useEffect(() => {
    if (selectedPlayerId !== null && !analysis.activeIds.includes(selectedPlayerId)) {
      setSelectedPlayerId(analysis.activeIds[0] ?? null)
    }
  }, [analysis.activeIds, selectedPlayerId])

  const commitState = useCallback(
    (updater: (prev: TrackerState) => TrackerState, notePlayerId?: number) => {
      const prev = stateRef.current
      const next = updater(prev)
      if (next === prev) return
      const now = Date.now()
      const skipPush =
        notePlayerId !== undefined &&
        lastNoteUndoRef.current?.playerId === notePlayerId &&
        now - lastNoteUndoRef.current.time < 1200
      if (!skipPush) {
        historyRef.current = [...historyRef.current.slice(-(MAX_UNDO_STEPS - 1)), prev]
      }
      lastNoteUndoRef.current =
        notePlayerId !== undefined ? { playerId: notePlayerId, time: now } : null
      stateRef.current = next
      setState(next)
    },
    [],
  )

  const handleUndo = useCallback(() => {
    const stack = historyRef.current
    if (stack.length === 0) return
    const previous = stack[stack.length - 1]
    historyRef.current = stack.slice(0, -1)
    lastNoteUndoRef.current = null
    const restoredRound = previous.rounds[previous.activeRoundIndex] ?? previous.rounds[previous.rounds.length - 1]
    if (restoredRound) {
      positionsRef.current = restoredRound.positions
      setLivePositions(restoredRound.positions)
    }
    stateRef.current = previous
    setState(previous)
    onSuccess('已撤销上一步')
  }, [onSuccess])

  // Keyboard shortcuts for fast live-match tracking (ignored inside form inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault()
        handleUndo()
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const ids = analysis.activeIds
      if (ids.length === 0) return

      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        const currIdx = selectedPlayerId !== null ? ids.indexOf(selectedPlayerId) : -1
        const nextIdx =
          currIdx === -1
            ? 0
            : e.key === 'ArrowLeft'
              ? (currIdx - 1 + ids.length) % ids.length
              : (currIdx + 1) % ids.length
        setSelectedPlayerId(ids[nextIdx])
        return
      }

      if (selectedPlayerId === null) return

      if (e.key === 'k' || e.key === 'K') {
        e.preventDefault()
        commitState((prev) =>
          updatePlayerIdentity(prev, selectedPlayerId, {
            hasKnife: !prev.playersMeta[selectedPlayerId]?.hasKnife,
          }),
        )
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [analysis.activeIds, selectedPlayerId, currentRound.frozen, commitState, handleUndo])

  function handleRequestSwitchCount(count: PlayerCount) {
    if (count === state.playerCount) {
      setPendingSwitchCount(null)
      return
    }
    if (hasAnyMatchProgress(state)) {
      setPendingSwitchCount(count)
      return
    }
    const fresh = createFreshState(count)
    historyRef.current = []
    setState(fresh)
    setSelectedPlayerId(1)
    setPendingSwitchCount(null)
    onSuccess(`已切换至 ${count} 人局`)
  }

  function handleConfirmSwitchCount(count: PlayerCount) {
    const fresh = createFreshState(count)
    historyRef.current = []
    setState(fresh)
    setSelectedPlayerId(1)
    setPendingSwitchCount(null)
    setConfirmReset(false)
    onSuccess(`已开启新的 ${count} 人局`)
  }

  function handleResetMatch() {
    const fresh = createFreshState(state.playerCount)
    historyRef.current = []
    setState(fresh)
    setSelectedPlayerId(1)
    setConfirmReset(false)
    onSuccess(`已重置 ${state.playerCount} 人局记录`)
  }

  function handleFinishRound() {
    const latestIdx = state.rounds.length - 1
    const latestRound = state.rounds[latestIdx]
    if (!latestRound || latestRound.frozen) {
      onError('当前轮次已冻结')
      return
    }
    // Commit latest dragged/animated positions into the frozen snapshot
    const withCommittedPos = updateRoundPositions(state, latestIdx, positionsRef.current)
    const next = finishCurrentRound(withCommittedPos)
    const nextActiveIds = analyzeRound(next, next.activeRoundIndex).activeIds
    historyRef.current = [...historyRef.current.slice(-(MAX_UNDO_STEPS - 1)), withCommittedPos]
    setState(next)
    setSelectedPlayerId(nextActiveIds[0] ?? null)
    onSuccess(`第 ${latestRound.roundNumber} 轮已冻结，已开启第 ${latestRound.roundNumber + 1} 轮`)
  }

  function handleUpdateIdentity(
    playerId: number,
    patch: {
      alignment?: SuspectAlignment
      claimedRoleSlug?: string
      claimedRoleName?: string
      hasKnife?: boolean
    },
  ) {
    commitState((prev) => updatePlayerIdentity(prev, playerId, patch))
  }

  const isViewingLatestUnfrozen =
    state.activeRoundIndex === state.rounds.length - 1 && !currentRound.frozen

  return (
    <div className="flex flex-col gap-2 lg:h-full lg:min-h-0">
      <title>单局记牌器 - 鹅鸭杀手游图鉴</title>

      {/* Ultra-Compact Single-Line Top Bar + Single-Line Summary Strip */}
      <section className="shrink-0 rounded-xl border border-slate-200/90 bg-white px-2.5 py-1.5 shadow-2xs space-y-1.5">
        {/* Row 1: Player Count Dropdown | Centered Round Timeline (scrollable) | Finish & Reset */}
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
          <div className="flex shrink-0 items-center">
            <select
              value={state.playerCount}
              onChange={(e) => handleRequestSwitchCount(Number(e.target.value) as PlayerCount)}
              aria-label="选择房间人数"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs sm:text-[13px] font-bold text-slate-900 shadow-2xs transition-colors hover:bg-slate-100 focus:border-sky-500 focus:bg-white focus:outline-none cursor-pointer"
            >
              {PLAYER_COUNTS.map((count) => (
                <option key={count} value={count}>
                  {count}人局
                </option>
              ))}
            </select>
          </div>

          <div className="flex min-w-0 items-center overflow-x-auto">
            <div className="mx-auto flex items-center gap-1.5">
              {state.rounds.map((r, idx) => {
                const active = idx === state.activeRoundIndex
                return (
                  <button
                    key={r.roundNumber}
                    type="button"
                    onClick={() => setState((prev) => ({ ...prev, activeRoundIndex: idx }))}
                    title={r.frozen ? `第 ${r.roundNumber} 轮（已冻结）` : `第 ${r.roundNumber} 轮（进行中）`}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs sm:text-[13px] font-semibold transition-all whitespace-nowrap cursor-pointer ${
                      active
                        ? r.frozen
                          ? 'border-indigo-500 bg-indigo-600 text-white shadow-2xs'
                          : 'border-sky-600 bg-sky-600 text-white shadow-2xs'
                        : r.frozen
                          ? 'border-indigo-200/80 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100/70'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {r.frozen && <Lock className="h-3 w-3" />}
                    <span>{r.frozen ? `${r.roundNumber}轮` : `第${r.roundNumber}轮`}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isViewingLatestUnfrozen ? (
              <button
                type="button"
                onClick={handleFinishRound}
                className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 px-3 py-1.5 text-xs sm:text-[13px] font-bold text-white shadow-2xs hover:from-emerald-700 hover:to-teal-700 active:scale-[0.98] whitespace-nowrap cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                完结第{currentRound.roundNumber}轮 →
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setState((prev) => ({ ...prev, activeRoundIndex: prev.rounds.length - 1 }))
                }
                className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs sm:text-[13px] font-bold text-white hover:bg-sky-700 whitespace-nowrap cursor-pointer"
              >
                回第{state.rounds[state.rounds.length - 1].roundNumber}轮
              </button>
            )}

            {confirmReset ? (
              <div className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-1.5 py-0.5 whitespace-nowrap">
                <button
                  type="button"
                  onClick={handleResetMatch}
                  className="rounded bg-rose-600 px-2 py-1 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
                >
                  确定清空
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs sm:text-[13px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重置
              </button>
            )}
          </div>
        </div>

        {pendingSwitchCount !== null && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-900">
            <span>切换至 {pendingSwitchCount}人局 将清空当前记录，确定继续？</span>
            <button
              type="button"
              onClick={() => handleConfirmSwitchCount(pendingSwitchCount)}
              className="rounded bg-amber-600 px-2 py-0.5 font-bold text-white hover:bg-amber-700 cursor-pointer"
            >
              确定切换
            </button>
            <button
              type="button"
              onClick={() => setPendingSwitchCount(null)}
              className="rounded bg-white px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              取消
            </button>
          </div>
        )}

      </section>

      {/* Main Full-Height Expanded Workspace */}
      <section className="flex-1 min-h-0 grid grid-cols-1 gap-2.5 lg:grid-cols-[minmax(0,1fr)_370px] xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="min-w-0 min-h-0 flex flex-col gap-1.5 lg:h-full">
          {/* Unified Top Eliminated Zone (current-round clickable to restore; earlier rounds locked) */}
          {(analysis.eliminatedBeforeRound.length > 0 || analysis.eliminatedThisRound.size > 0) && (
            <div
              className="shrink-0 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 shadow-2xs"
              aria-label="出局区"
            >
              <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 shrink-0">
                <Skull className="h-3.5 w-3.5 text-slate-500" />
                出局区({analysis.eliminatedBeforeRound.length + analysis.eliminatedThisRound.size})
              </span>

              {Array.from(analysis.eliminatedThisRound)
                .sort((a, b) => a - b)
                .map((id) => {
                  const meta = state.playersMeta[id]
                  const c = getPlayerColor(id)
                  const canRevive = !currentRound.frozen
                  return canRevive ? (
                    <button
                      key={`dead-now-${id}`}
                      type="button"
                      onClick={() => commitState((prev) => togglePlayerEliminated(prev, id))}
                      title={`点击取消 ${id} 号出局并放回画布`}
                      aria-label={`取消${id}号出局`}
                      className="group inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-50 pl-1 pr-2 py-0.5 text-xs font-bold text-slate-700 transition-all hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800 cursor-pointer"
                    >
                      <span
                        style={{ backgroundColor: c.bg, color: c.text }}
                        className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-black opacity-75 ring-1 ring-white transition-opacity group-hover:opacity-100"
                      >
                        {id}
                      </span>
                      {meta?.claimedRoleName && (
                        <span className="text-[11px] font-medium text-slate-500 group-hover:text-emerald-700">
                          {meta.claimedRoleName}
                        </span>
                      )}
                      <span className="text-[10px] font-bold text-emerald-700">取消出局</span>
                    </button>
                  ) : (
                    <span
                      key={`dead-now-${id}`}
                      title={`第 ${currentRound.roundNumber} 轮出局`}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 pl-1 pr-2 py-0.5 text-xs font-semibold text-slate-500"
                    >
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-400 text-[11px] font-black text-white">
                        {id}
                      </span>
                      <span className="text-[10px] text-slate-400">R{currentRound.roundNumber}</span>
                    </span>
                  )
                })}

              {analysis.eliminatedBeforeRound.map((id) => {
                const meta = state.playersMeta[id]
                return (
                  <span
                    key={`dead-prev-${id}`}
                    title={`第 ${meta?.eliminatedRound} 轮出局（完结轮次后已锁定）`}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100/90 pl-1 pr-2 py-0.5 text-xs font-semibold text-slate-500"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-400 text-[11px] font-black text-white line-through">
                      {id}
                    </span>
                    {meta?.claimedRoleName && (
                      <span className="text-[11px] text-slate-400">{meta.claimedRoleName}</span>
                    )}
                    <Lock className="h-2.5 w-2.5 text-slate-400" />
                    <span className="text-[10px] text-slate-400">R{meta?.eliminatedRound}</span>
                  </span>
                )
              })}
            </div>
          )}

          <TrackerCanvas
            round={currentRound}
            positions={livePositions}
            playersMeta={state.playersMeta}
            selfPlayerId={state.selfPlayerId ?? null}
            analysis={analysis}
            selectedPlayerId={selectedPlayerId}
            showLabelsOnCanvas={state.showLabelsOnCanvas}
            onSelectPlayer={setSelectedPlayerId}
            onConnectProtect={(fromId, toId) =>
              commitState((prev) => toggleGroupedWith(prev, fromId, toId))
            }
            onToggleEliminated={(p) => commitState((prev) => togglePlayerEliminated(prev, p))}
            onToggleSelf={(p) => commitState((prev) => toggleSelfPlayer(prev, p))}
            onToggleKnife={(p) =>
              commitState((prev) =>
                updatePlayerIdentity(prev, p, { hasKnife: !prev.playersMeta[p]?.hasKnife }),
              )
            }
            onToggleLabels={() =>
              setState((prev) => ({ ...prev, showLabelsOnCanvas: !prev.showLabelsOnCanvas }))
            }
          />
        </div>

        <div className="min-w-0 min-h-0 lg:h-full">
          <PlayerInspector
            playerCount={state.playerCount}
            playerId={selectedPlayerId}
            round={currentRound}
            prevRound={state.activeRoundIndex > 0 ? state.rounds[state.activeRoundIndex - 1] : undefined}
            playersMeta={state.playersMeta}
            isSelf={selectedPlayerId !== null && state.selfPlayerId === selectedPlayerId}
            analysis={analysis}
            roles={roles}
            onSelectPlayer={setSelectedPlayerId}
            onUpdateNote={(p, note) => commitState((prev) => updatePlayerNote(prev, p, note), p)}
            onUpdateIdentity={handleUpdateIdentity}
          />
        </div>
      </section>
    </div>
  )
}
