import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Link2,
  Lock,
  MessageSquare,
  RotateCcw,
  Skull,
  Sword,
  UserCheck,
  Users,
} from 'lucide-react'
import type { Role } from '../../types/role'
import {
  getPlayerColor,
  type PlayerMeta,
  type PlayerRoundEntry,
  type SuspectAlignment,
  type TrackerRound,
} from '../../types/tracker'
import type { RoundAnalysis } from '../../lib/trackerGraph'

interface PlayerInspectorProps {
  playerId: number | null
  round: TrackerRound
  playersMeta: Record<number, PlayerMeta>
  analysis: RoundAnalysis
  roles: Role[]
  onSelectPlayer: (playerId: number) => void
  onToggleGroup: (playerId: number, targetId: number) => void
  onSyncMutualGroup: (playerId: number, targetId: number) => void
  onToggleMeet: (playerId: number, targetId: number) => void
  onUpdateNote: (playerId: number, note: string) => void
  onToggleSpoken: (playerId: number) => void
  onToggleEliminated: (playerId: number) => void
  onUpdateIdentity: (
    playerId: number,
    patch: {
      alignment?: SuspectAlignment
      claimedRoleSlug?: string
      claimedRoleName?: string
      hasKnife?: boolean
    },
  ) => void
}

const QUICK_NOTES = ['做任务', '报警人', '刚从管道来', '强保他人', '发言划水', '疑似狼/中立']

const ALIGNMENT_OPTIONS: Array<{ key: SuspectAlignment; label: string; activeClass: string }> = [
  { key: 'unknown', label: '未知', activeClass: 'bg-slate-900 text-white border-slate-900' },
  { key: 'goose', label: '偏鹅', activeClass: 'bg-emerald-600 text-white border-emerald-600' },
  { key: 'duck', label: '偏鸭', activeClass: 'bg-red-600 text-white border-red-600' },
  { key: 'neutral', label: '中立', activeClass: 'bg-amber-500 text-white border-amber-500' },
]

export function PlayerInspector({
  playerId,
  round,
  playersMeta,
  analysis,
  roles,
  onSelectPlayer,
  onToggleGroup,
  onSyncMutualGroup,
  onToggleMeet,
  onUpdateNote,
  onToggleSpoken,
  onToggleEliminated,
  onUpdateIdentity,
}: PlayerInspectorProps) {
  const [roleFilter, setRoleFilter] = useState('')

  const filteredRoles = useMemo(() => {
    const q = roleFilter.trim().toLowerCase()
    if (!q) return roles
    return roles.filter(
      (r) => r.name.toLowerCase().includes(q) || r.english_name.toLowerCase().includes(q),
    )
  }, [roles, roleFilter])

  if (playerId === null || !analysis.activeIds.includes(playerId)) {
    return (
      <aside className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs space-y-3 lg:h-full">
        <div>
          <h2 className="text-sm font-bold text-slate-900">快捷记牌面板</h2>
          <p className="mt-1 text-xs text-slate-500">点击左侧气球或下方号码开始记录。</p>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {analysis.activeIds.map((id) => {
            const c = getPlayerColor(id)
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectPlayer(id)}
                style={{ backgroundColor: c.bg, color: c.text }}
                className="flex h-9 items-center justify-center rounded-xl text-xs font-black shadow-2xs hover:scale-105 cursor-pointer"
              >
                {id}
              </button>
            )
          })}
        </div>
      </aside>
    )
  }

  const color = getPlayerColor(playerId)
  const entry: PlayerRoundEntry = round.entries[playerId] ?? {
    playerId,
    groupedWith: [],
    metWith: [],
    note: '',
    hasSpoken: false,
  }
  const meta = playersMeta[playerId]
  const isDeadThisRound = analysis.eliminatedThisRound.has(playerId)
  const soloLevel = analysis.soloByPlayer[playerId] ?? 'none'
  const streak = analysis.consecutiveSoloByPlayer[playerId] ?? 0
  const mutualList = analysis.mutualPartners[playerId] ?? []
  const peerIds = analysis.activeIds.filter((id) => id !== playerId)

  const currentIdx = analysis.activeIds.indexOf(playerId)
  const prevId =
    analysis.activeIds[(currentIdx - 1 + analysis.activeIds.length) % analysis.activeIds.length]
  const nextId = analysis.activeIds[(currentIdx + 1) % analysis.activeIds.length]

  const oneWayTargets = entry.groupedWith.filter(
    (targetId) => analysis.activeIds.includes(targetId) && !mutualList.includes(targetId),
  )

  function appendQuickNote(chip: string) {
    if (round.frozen || playerId === null) return
    const existing = entry.note.trim()
    if (existing.includes(chip)) return
    const next = existing ? `${existing}；${chip}` : chip
    onUpdateNote(playerId, next)
  }

  function handleClaimRoleChange(slug: string) {
    if (playerId === null) return
    if (!slug) {
      onUpdateIdentity(playerId, {
        claimedRoleSlug: '',
        claimedRoleName: '',
        alignment: 'unknown',
      })
      return
    }
    const found = roles.find((r) => r.slug === slug)
    if (found) {
      onUpdateIdentity(playerId, {
        claimedRoleSlug: found.slug,
        claimedRoleName: found.name,
        alignment: found.faction,
      })
    }
  }

  return (
    <aside className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden flex flex-col lg:h-full">
      {/* Header */}
      <div
        className="shrink-0 border-b border-slate-200/80 px-3 py-2"
        style={{ backgroundColor: color.softBg }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              style={{ backgroundColor: color.bg, color: color.text }}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-base font-black shadow-xs ring-2 ring-white"
            >
              {playerId}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-sm font-black text-slate-900">{playerId}号</span>
                {isDeadThisRound ? (
                  <span className="rounded-full bg-slate-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    出局
                  </span>
                ) : soloLevel === 'pure_solo' ? (
                  <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    纯单走{streak >= 2 ? `·连${streak}` : ''}
                  </span>
                ) : soloLevel === 'suspect_solo' ? (
                  <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    孤证{streak >= 2 ? `·连${streak}` : ''}
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    已互认
                  </span>
                )}
              </div>
              <p className="text-[10px] text-slate-600">
                {color.name} · 第{round.roundNumber}轮{round.frozen ? '（只读）' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onSelectPlayer(prevId)}
              title={`上一号（${prevId}号）`}
              aria-label="上一号"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/80 bg-white/90 text-slate-700 hover:bg-white shadow-2xs cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onSelectPlayer(nextId)}
              title={`下一号（${nextId}号）`}
              aria-label="下一号"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/80 bg-white/90 text-slate-700 hover:bg-white shadow-2xs cursor-pointer"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div className="p-3 space-y-2.5 flex-1 min-h-0 overflow-y-auto">
        {round.frozen && (
          <div className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-medium text-indigo-700">
            <Lock className="h-3 w-3 shrink-0" />
            已冻结轮次（只读），切回最新轮可编辑。
          </div>
        )}

        {/* Quick Status Row */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={round.frozen}
            onClick={() => onToggleEliminated(playerId)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
              isDeadThisRound
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700'
            }`}
          >
            {isDeadThisRound ? (
              <>
                <RotateCcw className="h-3 w-3" />
                恢复存活
              </>
            ) : (
              <>
                <Skull className="h-3 w-3" />
                标记出局
              </>
            )}
          </button>

          <button
            type="button"
            disabled={round.frozen}
            onClick={() => onToggleSpoken(playerId)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
              entry.hasSpoken
                ? 'border-sky-200 bg-sky-50 text-sky-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <UserCheck className="h-3 w-3" />
            {entry.hasSpoken ? '已发言' : '标为已发言'}
          </button>
        </div>

        {/* Section 1: Grouped With */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-800">
              <Users className="h-3.5 w-3.5 text-slate-500" />
              和谁抱团（互斥偶遇）
            </label>
            <span className="text-[10px] text-slate-400">已选 {entry.groupedWith.length}</span>
          </div>

          <div className="grid grid-cols-5 gap-1">
            {peerIds.map((targetId) => {
              const targetColor = getPlayerColor(targetId)
              const selected = entry.groupedWith.includes(targetId)
              const isMutual = mutualList.includes(targetId)
              return (
                <button
                  key={`grp-${targetId}`}
                  type="button"
                  disabled={round.frozen}
                  onClick={() => onToggleGroup(playerId, targetId)}
                  aria-pressed={selected}
                  style={
                    selected
                      ? {
                          backgroundColor: targetColor.bg,
                          color: targetColor.text,
                          borderColor: targetColor.bg,
                        }
                      : {
                          backgroundColor: targetColor.softBg,
                          borderColor: targetColor.border,
                        }
                  }
                  className={`flex h-8 items-center justify-center gap-0.5 rounded-lg border-2 text-[11px] font-black transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                    selected ? 'shadow-2xs scale-[1.03]' : 'text-slate-700 hover:brightness-95'
                  }`}
                >
                  {targetId}
                  {selected && isMutual && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                  {selected && !isMutual && <ArrowRight className="h-2.5 w-2.5 stroke-[2.5]" />}
                </button>
              )
            })}
          </div>

          {!round.frozen && oneWayTargets.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {oneWayTargets.map((targetId) => (
                <button
                  key={`sync-${targetId}`}
                  type="button"
                  onClick={() => onSyncMutualGroup(playerId, targetId)}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  <Link2 className="h-2.5 w-2.5" />
                  与{targetId}设为双向
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Section 2: Met With */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-800">
              <MessageSquare className="h-3.5 w-3.5 text-slate-500" />
              和谁偶遇（仅箭头指向）
            </label>
            <span className="text-[10px] text-slate-400">已选 {entry.metWith.length}</span>
          </div>

          <div className="grid grid-cols-5 gap-1">
            {peerIds.map((targetId) => {
              const targetColor = getPlayerColor(targetId)
              const selected = entry.metWith.includes(targetId)
              return (
                <button
                  key={`met-${targetId}`}
                  type="button"
                  disabled={round.frozen}
                  onClick={() => onToggleMeet(playerId, targetId)}
                  aria-pressed={selected}
                  style={
                    selected
                      ? {
                          backgroundColor: targetColor.bg,
                          color: targetColor.text,
                          borderColor: '#ffffff',
                          boxShadow: `0 0 0 2px ${targetColor.bg}`,
                        }
                      : {
                          backgroundColor: '#f8fafc',
                          borderColor: targetColor.border,
                        }
                  }
                  className={`flex h-8 items-center justify-center rounded-lg border-2 border-dashed text-[11px] font-black transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                    selected ? 'scale-[1.03]' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {targetId}
                </button>
              )
            })}
          </div>
        </div>

        {/* Section 3: Extra note */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold text-slate-800">备注补充</label>
          <textarea
            rows={2}
            disabled={round.frozen}
            value={entry.note}
            onChange={(e) => onUpdateNote(playerId, e.target.value)}
            placeholder="发言要点、所在房间或可疑行为..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:opacity-65"
          />
          {!round.frozen && (
            <div className="flex flex-wrap gap-1">
              {QUICK_NOTES.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => appendQuickNote(chip)}
                  className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                >
                  +{chip}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Section 4: Identity / Claimed Role (persists across rounds) */}
        <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-800 whitespace-nowrap">
              身份 / 职业（跨轮保留）
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {meta?.claimedRoleSlug && (
                <Link
                  to={`/roles/${meta.claimedRoleSlug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-sky-600 hover:text-sky-700 whitespace-nowrap"
                >
                  查技能
                  <ExternalLink className="h-2.5 w-2.5" />
                </Link>
              )}
              <button
                type="button"
                aria-pressed={Boolean(meta?.hasKnife)}
                onClick={() => onUpdateIdentity(playerId, { hasKnife: !meta?.hasKnife })}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  meta?.hasKnife
                    ? 'border-red-600 bg-red-600 text-white shadow-2xs hover:bg-red-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700'
                }`}
              >
                <Sword className="h-3 w-3" />
                {meta?.hasKnife ? '已带刀' : '带刀'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1">
            {ALIGNMENT_OPTIONS.map((opt) => {
              const hasRole = Boolean(meta?.claimedRoleSlug)
              const active = !hasRole && (meta?.alignment ?? 'unknown') === opt.key
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() =>
                    onUpdateIdentity(playerId, {
                      alignment: opt.key,
                      claimedRoleSlug: '',
                      claimedRoleName: '',
                    })
                  }
                  className={`rounded-lg border py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    active ? opt.activeClass : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>

          <div className="flex gap-1">
            <input
              type="text"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              placeholder="搜职业..."
              className="w-20 shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
            />
            <select
              value={meta?.claimedRoleSlug ?? ''}
              onChange={(e) => handleClaimRoleChange(e.target.value)}
              aria-label="选择认领或猜测的职业"
              className={`min-w-0 flex-1 rounded-lg border px-2 py-1.5 text-xs font-semibold focus:outline-none ${
                meta?.claimedRoleSlug
                  ? meta.alignment === 'duck'
                    ? 'border-red-500 bg-red-50 text-red-900 focus:border-red-600'
                    : meta.alignment === 'neutral'
                      ? 'border-amber-500 bg-amber-50 text-amber-900 focus:border-amber-600'
                      : 'border-emerald-500 bg-emerald-50 text-emerald-900 focus:border-emerald-600'
                  : 'border-slate-200 bg-slate-50 text-slate-800 font-medium focus:border-sky-500 focus:bg-white'
              }`}
            >
              <option value="">未标明职业</option>
              {filteredRoles.map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.name}（{r.faction === 'goose' ? '鹅' : r.faction === 'duck' ? '鸭' : '中立'}）
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </aside>
  )
}
