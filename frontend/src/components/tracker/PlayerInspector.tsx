import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Lock,
  Sword,
  Users,
} from 'lucide-react'
import type { Role } from '../../types/role'
import {
  getPlayerColor,
  type PlayerCount,
  type PlayerMeta,
  type PlayerRoundEntry,
  type SuspectAlignment,
  type TrackerRound,
} from '../../types/tracker'
import type { RoundAnalysis } from '../../lib/trackerGraph'
import { getRolesForPool, isFullPoolPlayerCount } from '../../lib/trackerRolePools'
import { getRoleIcon } from '../../lib/trackerRoleIcons'

interface PlayerInspectorProps {
  playerCount: PlayerCount
  playerId: number | null
  round: TrackerRound
  playersMeta: Record<number, PlayerMeta>
  analysis: RoundAnalysis
  roles: Role[]
  onSelectPlayer: (playerId: number) => void
  onToggleGroup: (playerId: number, targetId: number) => void
  onUpdateNote: (playerId: number, note: string) => void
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

const QUICK_NOTES = [
  '报警人',
  '跳身份',
  '对跳',
  '踩人',
  '目击刀人',
  '做任务',
  '发言划水',
  '位置对不上',
]

const ALIGNMENT_OPTIONS: Array<{ key: SuspectAlignment; label: string; activeClass: string }> = [
  { key: 'unknown', label: '未知', activeClass: 'bg-slate-900 text-white border-slate-900' },
  { key: 'goose', label: '偏鹅', activeClass: 'bg-emerald-600 text-white border-emerald-600' },
  { key: 'duck', label: '偏鸭', activeClass: 'bg-red-600 text-white border-red-600' },
  { key: 'neutral', label: '中立', activeClass: 'bg-amber-500 text-white border-amber-500' },
]

export function PlayerInspector({
  playerCount,
  playerId,
  round,
  playersMeta,
  analysis,
  roles,
  onSelectPlayer,
  onToggleGroup,
  onUpdateNote,
  onUpdateIdentity,
}: PlayerInspectorProps) {
  const [useFullPool, setUseFullPool] = useState(() => isFullPoolPlayerCount(playerCount))

  useEffect(() => {
    setUseFullPool(isFullPoolPlayerCount(playerCount))
  }, [playerCount])

  const currentMeta = playerId !== null ? playersMeta[playerId] : undefined
  const activeFactionFilter: SuspectAlignment =
    currentMeta && !currentMeta.claimedRoleSlug ? currentMeta.alignment : 'unknown'

  const standardPoolCount = useMemo(() => getRolesForPool(roles, false).length, [roles])

  const poolRoles = useMemo(() => {
    const pool = getRolesForPool(roles, useFullPool)
    const list =
      activeFactionFilter !== 'unknown'
        ? pool.filter((r) => r.faction === activeFactionFilter)
        : pool

    const selectedSlug = currentMeta?.claimedRoleSlug
    if (selectedSlug && !list.some((r) => r.slug === selectedSlug)) {
      const savedRole = roles.find((r) => r.slug === selectedSlug)
      if (savedRole) {
        return [savedRole, ...list]
      }
    }
    return list
  }, [roles, useFullPool, activeFactionFilter, currentMeta?.claimedRoleSlug])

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
  const nextId =
    analysis.activeIds[(currentIdx + 1) % analysis.activeIds.length]

  function appendQuickNote(chip: string) {
    if (round.frozen || playerId === null) return
    const existing = entry.note.trim()
    if (existing.includes(chip)) return
    const next = existing ? `${existing}；${chip}` : chip
    onUpdateNote(playerId, next)
  }

  function handleSelectRoleChip(role: Role) {
    if (playerId === null) return
    if (meta?.claimedRoleSlug === role.slug) {
      onUpdateIdentity(playerId, {
        claimedRoleSlug: '',
        claimedRoleName: '',
        alignment: 'unknown',
      })
      return
    }
    onUpdateIdentity(playerId, {
      claimedRoleSlug: role.slug,
      claimedRoleName: role.name,
      alignment: role.faction,
    })
  }

  return (
    <aside className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden flex flex-col lg:h-full">
      {/* Header */}
      <div
        className="shrink-0 border-b border-slate-200/80 px-3.5 py-2.5"
        style={{ backgroundColor: color.softBg }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              style={{ backgroundColor: color.bg, color: color.text }}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-base font-black shadow-xs ring-2 ring-white"
            >
              {playerId}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[15px] font-black text-slate-900 leading-tight">{playerId}号</span>
                {isDeadThisRound ? (
                  <span className="rounded-full bg-slate-700 px-2 py-0.5 text-[11px] font-bold text-white leading-none">
                    出局
                  </span>
                ) : soloLevel === 'pure_solo' ? (
                  <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white leading-none">
                    单走{streak >= 2 ? `·连${streak}` : ''}
                  </span>
                ) : soloLevel === 'suspect_solo' ? (
                  <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white leading-none">
                    单保{streak >= 2 ? `·连${streak}` : ''}
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white leading-none">
                    已互保
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-600 leading-none">
                {color.name} · 第{round.roundNumber}轮{round.frozen ? '（只读）' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onSelectPlayer(prevId)}
              title={`上一号（${prevId}号）`}
              aria-label="上一号"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/80 bg-white/90 text-slate-700 hover:bg-white shadow-2xs cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onSelectPlayer(nextId)}
              title={`下一号（${nextId}号）`}
              aria-label="下一号"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/80 bg-white/90 text-slate-700 hover:bg-white shadow-2xs cursor-pointer"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="p-3 pr-3.5 space-y-3 flex-1 min-h-0 overflow-y-auto">
        {round.frozen && (
          <div className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            已冻结轮次（只读），切回最新轮可编辑。
          </div>
        )}

        {/* Section 1: Grouped With */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-1.5 text-[13px] font-bold text-slate-800">
              <Users className="h-4 w-4 text-slate-500" />
              保谁（几号保几号）
            </label>
            <span className="text-xs font-medium text-slate-500">已选 {entry.groupedWith.length}</span>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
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
                  className={`flex h-9 items-center justify-center gap-0.5 rounded-lg border-2 text-[13px] font-black transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                    selected ? 'shadow-2xs scale-[1.03]' : 'text-slate-700 hover:brightness-95'
                  }`}
                >
                  {targetId}
                  {selected && isMutual && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                  {selected && !isMutual && <ArrowRight className="h-3.5 w-3.5 stroke-[2.5]" />}
                </button>
              )
            })}
          </div>
        </div>

        {/* Section 2: Extra note */}
        <div className="space-y-2 border-t border-slate-100 pt-2.5">
          <label className="block text-[13px] font-bold text-slate-800">备注补充</label>
          <textarea
            rows={2}
            disabled={round.frozen}
            value={entry.note}
            onChange={(e) => onUpdateNote(playerId, e.target.value)}
            placeholder="发言要点、所在房间或可疑行为..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-[13px] leading-snug text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:opacity-65"
          />
          {!round.frozen && (
            <div className="flex flex-wrap gap-1.5">
              {QUICK_NOTES.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => appendQuickNote(chip)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                >
                  +{chip}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Section 3: Identity / Claimed Role (persists across rounds) */}
        <div className="space-y-2 border-t border-slate-100 pt-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[13px] font-bold text-slate-800 whitespace-nowrap">
                身份 / 职业
              </span>
              <button
                type="button"
                onClick={() => setUseFullPool((v) => !v)}
                title={
                  useFullPool
                    ? '当前为全职业池（13人+默认），点击切回10/12人常规精简池'
                    : '当前为10/12人常规精简池，点击展开全部职业'
                }
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  useFullPool
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                    : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                {useFullPool ? `全${roles.length}` : `常规${standardPoolCount}`}
              </button>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {meta?.claimedRoleSlug && (
                <Link
                  to={`/roles/${meta.claimedRoleSlug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-sky-600 hover:text-sky-700 whitespace-nowrap"
                >
                  查技能
                  <ExternalLink className="h-3 w-3" />
                </Link>
              )}
              <button
                type="button"
                aria-pressed={Boolean(meta?.hasKnife)}
                onClick={() => onUpdateIdentity(playerId, { hasKnife: !meta?.hasKnife })}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  meta?.hasKnife
                    ? 'border-red-600 bg-red-600 text-white shadow-2xs hover:bg-red-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700'
                }`}
              >
                <Sword className="h-3.5 w-3.5" />
                {meta?.hasKnife ? '已带刀' : '带刀'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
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
                  className={`rounded-lg border py-1.5 text-[13px] font-bold transition-colors cursor-pointer ${
                    active ? opt.activeClass : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap gap-1.5 pt-0.5" role="group" aria-label="按出现频率平铺选择职业">
            {poolRoles.map((r) => {
              const selected = meta?.claimedRoleSlug === r.slug
              const colorClass = selected
                ? r.faction === 'duck'
                  ? 'border-red-600 bg-red-600 text-white shadow-sm'
                  : r.faction === 'neutral'
                    ? 'border-amber-500 bg-amber-500 text-white shadow-sm'
                    : 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                : r.faction === 'duck'
                  ? 'border-red-200/90 bg-red-50/55 text-red-800 hover:bg-red-100/90'
                  : r.faction === 'neutral'
                    ? 'border-amber-200/90 bg-amber-50/55 text-amber-800 hover:bg-amber-100/90'
                    : 'border-emerald-200/90 bg-emerald-50/55 text-emerald-800 hover:bg-emerald-100/90'
              return (
                <button
                  key={r.slug}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectRoleChip(r)}
                  title={`${r.name}（${r.faction === 'goose' ? '鹅' : r.faction === 'duck' ? '鸭' : '中立'}）`}
                  className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 py-1 text-[13px] font-bold leading-none transition-all cursor-pointer ${colorClass}`}
                >
                  {r.avatar_url ? (
                    <img
                      src={r.avatar_url}
                      alt=""
                      className="h-[17px] w-[17px] shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span className="shrink-0 text-[16px] leading-none" aria-hidden="true">
                      {getRoleIcon(r.slug, r.faction)}
                    </span>
                  )}
                  <span>{r.name}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </aside>
  )
}
