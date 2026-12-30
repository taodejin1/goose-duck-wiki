import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  RotateCcw,
  Skull,
  UserX,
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
  syncBidirectionalGroup,
  toggleGroupedWith,
  toggleMetWith,
  togglePlayerEliminated,
  togglePlayerSpoken,
  updatePlayerIdentity,
  updatePlayerNote,
  updateRoundPositions,
} from '../lib/trackerStorage'
import { TrackerCanvas } from '../components/tracker/TrackerCanvas'
import { PlayerInspector } from '../components/tracker/PlayerInspector'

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
    return `${currentRound.roundNumber}|${left}|${pure}|${suspect}|${clusters}|${mutual}`
  }, [currentRound.roundNumber, analysis])

  useEffect(() => {
    if (currentRound.frozen) return

    const targetPositions = computeTwoZoneLayout(analysis, positionsRef.current)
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

  const handleDragPlayer = useCallback(
    (playerId: number, x: number, y: number, commit: boolean) => {
      const next = {
        ...positionsRef.current,
        [playerId]: { x, y, pinned: true },
      }
      positionsRef.current = next
      setLivePositions(next)
      if (commit) {
        setState((prev) => updateRoundPositions(prev, prev.activeRoundIndex, next))
      }
    },
    [],
  )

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
    setState(fresh)
    setSelectedPlayerId(1)
    setPendingSwitchCount(null)
    onSuccess(`已切换至 ${count} 人局`)
  }

  function handleConfirmSwitchCount(count: PlayerCount) {
    const fresh = createFreshState(count)
    setState(fresh)
    setSelectedPlayerId(1)
    setPendingSwitchCount(null)
    setConfirmReset(false)
    onSuccess(`已开启新的 ${count} 人局`)
  }

  function handleResetMatch() {
    const fresh = createFreshState(state.playerCount)
    setState(fresh)
    setSelectedPlayerId(1)
    setConfirmReset(false)
    onSuccess(`已重置 ${state.playerCount} 人局记录`)
  }

  function handleRelayout() {
    const resetPos = computeTwoZoneLayout(analysis, undefined, true)
    positionsRef.current = resetPos
    setLivePositions(resetPos)
    setState((prev) => updateRoundPositions(prev, prev.activeRoundIndex, resetPos))
    onSuccess('已重新按左右分区整理布局')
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
    setState((prev) => updatePlayerIdentity(prev, playerId, patch))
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

        {/* Row 2: Strictly Single-Line Scrollable Deduction Summary Strip */}
        <div className="flex items-center overflow-x-auto whitespace-nowrap border-t border-slate-100 pt-1.5 pb-0.5 text-xs sm:text-sm">
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-bold text-rose-700">
              <UserX className="h-4 w-4" />
              纯单走({analysis.pureSoloIds.length})
            </span>
            {analysis.pureSoloIds.length === 0 ? (
              <span className="text-xs text-slate-400">无</span>
            ) : (
              analysis.pureSoloIds.map((id) => {
                const c = getPlayerColor(id)
                const streak = analysis.consecutiveSoloByPlayer[id] ?? 0
                return (
                  <button
                    key={`pure-${id}`}
                    type="button"
                    onClick={() => setSelectedPlayerId(id)}
                    style={{ backgroundColor: c.bg, color: c.text }}
                    className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-extrabold shadow-2xs hover:scale-105 cursor-pointer"
                  >
                    {id}
                    {streak >= 2 ? `·连${streak}` : '号'}
                  </button>
                )
              })
            )}
          </div>

          <span className="mx-[52px] h-4 w-px shrink-0 bg-slate-200" aria-hidden="true" />

          <div className="flex shrink-0 items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-bold text-amber-700">
              <AlertTriangle className="h-4 w-4" />
              孤证({analysis.suspectSoloIds.length})
            </span>
            {analysis.suspectSoloIds.length === 0 ? (
              <span className="text-xs text-slate-400">无</span>
            ) : (
              analysis.suspectSoloIds.map((id) => {
                const c = getPlayerColor(id)
                const streak = analysis.consecutiveSoloByPlayer[id] ?? 0
                return (
                  <button
                    key={`sus-${id}`}
                    type="button"
                    onClick={() => setSelectedPlayerId(id)}
                    style={{ backgroundColor: c.bg, color: c.text }}
                    className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-extrabold shadow-2xs hover:scale-105 cursor-pointer"
                  >
                    {id}
                    {streak >= 2 ? `·连${streak}` : '号'}
                  </button>
                )
              })
            )}
          </div>

          <span className="mx-[52px] h-4 w-px shrink-0 bg-slate-200" aria-hidden="true" />

          <div className="flex shrink-0 items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-bold text-indigo-700">
              <AlertTriangle className="h-4 w-4" />
              矛盾({analysis.contradictions.length})
            </span>
            {analysis.contradictions.length === 0 ? (
              <span className="text-xs text-slate-400">无</span>
            ) : (
              analysis.contradictions.slice(0, 6).map((item) => (
                <button
                  key={`c-${item.from}-${item.to}`}
                  type="button"
                  onClick={() => setSelectedPlayerId(item.from)}
                  className="rounded-full border border-amber-300 bg-amber-50/70 px-2.5 py-0.5 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  {item.from}→{item.to}未互认
                </button>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Main Full-Height Expanded Workspace */}
      <section className="flex-1 min-h-0 grid grid-cols-1 gap-2.5 lg:grid-cols-[minmax(0,1fr)_325px] xl:grid-cols-[minmax(0,1fr)_345px]">
        <div className="min-w-0 min-h-0 flex flex-col gap-1.5 lg:h-full">
          <TrackerCanvas
            round={currentRound}
            positions={livePositions}
            playersMeta={state.playersMeta}
            analysis={analysis}
            selectedPlayerId={selectedPlayerId}
            showMeetLines={state.showMeetLines}
            showLabelsOnCanvas={state.showLabelsOnCanvas}
            onSelectPlayer={setSelectedPlayerId}
            onDragPlayer={handleDragPlayer}
            onToggleMeetLines={() =>
              setState((prev) => ({ ...prev, showMeetLines: !prev.showMeetLines }))
            }
            onToggleLabels={() =>
              setState((prev) => ({ ...prev, showLabelsOnCanvas: !prev.showLabelsOnCanvas }))
            }
            onRelayout={handleRelayout}
          />

          {/* Eliminated players tray */}
          {analysis.eliminatedBeforeRound.length > 0 && (
            <div className="shrink-0 flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/90 px-2.5 py-1 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                <Skull className="h-3 w-3" />
                已出局({analysis.eliminatedBeforeRound.length})：
              </span>
              {analysis.eliminatedBeforeRound.map((id) => {
                const meta = state.playersMeta[id]
                return (
                  <button
                    key={`dead-${id}`}
                    type="button"
                    disabled={currentRound.frozen}
                    onClick={() => setState((prev) => togglePlayerEliminated(prev, id))}
                    title={currentRound.frozen ? `第 ${meta?.eliminatedRound} 轮出局` : '点击撤销出局'}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-500 line-through hover:no-underline hover:text-emerald-700 hover:border-emerald-300 cursor-pointer disabled:cursor-default disabled:hover:line-through disabled:hover:text-slate-500 disabled:hover:border-slate-300"
                  >
                    {id}号
                    {meta?.claimedRoleName && (
                      <span className="text-[10px] no-underline text-slate-400">
                        ({meta.claimedRoleName})
                      </span>
                    )}
                    <span className="text-[10px] no-underline text-slate-400">
                      R{meta?.eliminatedRound}
                    </span>
                  </button>
                )
              })}
              {!currentRound.frozen && (
                <span className="text-[10px] text-slate-400">（点击可复活）</span>
              )}
            </div>
          )}
        </div>

        <div className="min-w-0 min-h-0 lg:h-full">
          <PlayerInspector
            playerId={selectedPlayerId}
            round={currentRound}
            playersMeta={state.playersMeta}
            analysis={analysis}
            roles={roles}
            onSelectPlayer={setSelectedPlayerId}
            onToggleGroup={(p, t) => setState((prev) => toggleGroupedWith(prev, p, t))}
            onSyncMutualGroup={(p, t) => setState((prev) => syncBidirectionalGroup(prev, p, t))}
            onToggleMeet={(p, t) => setState((prev) => toggleMetWith(prev, p, t))}
            onUpdateNote={(p, note) => setState((prev) => updatePlayerNote(prev, p, note))}
            onToggleSpoken={(p) => setState((prev) => togglePlayerSpoken(prev, p))}
            onToggleEliminated={(p) => setState((prev) => togglePlayerEliminated(prev, p))}
            onUpdateIdentity={handleUpdateIdentity}
          />
        </div>
      </section>
    </div>
  )
}
