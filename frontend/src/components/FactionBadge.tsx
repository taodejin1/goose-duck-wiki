import { Feather, Flame, Sparkles } from 'lucide-react'
import type { Faction, Tier } from '../types/role'

export interface FactionMeta {
  label: string
  shortLabel: string
  badgeClass: string
  tabActiveClass: string
  avatarGradient: string
  borderAccent: string
  surfaceTint: string
}

export const FACTION_META: Record<Faction, FactionMeta> = {
  goose: {
    label: '鹅阵营',
    shortLabel: '鹅',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    tabActiveClass: 'bg-sky-600 text-white shadow-sm shadow-sky-600/20',
    avatarGradient: 'from-sky-400 via-sky-500 to-blue-600',
    borderAccent: 'border-sky-200/80 hover:border-sky-300',
    surfaceTint: 'from-sky-50/70 to-white',
  },
  duck: {
    label: '鸭阵营',
    shortLabel: '鸭',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    tabActiveClass: 'bg-rose-600 text-white shadow-sm shadow-rose-600/20',
    avatarGradient: 'from-rose-400 via-rose-500 to-red-600',
    borderAccent: 'border-rose-200/80 hover:border-rose-300',
    surfaceTint: 'from-rose-50/70 to-white',
  },
  neutral: {
    label: '中立阵营',
    shortLabel: '中立',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    tabActiveClass: 'bg-violet-600 text-white shadow-sm shadow-violet-600/20',
    avatarGradient: 'from-violet-400 via-violet-500 to-purple-600',
    borderAccent: 'border-violet-200/80 hover:border-violet-300',
    surfaceTint: 'from-violet-50/70 to-white',
  },
}

const TIER_META: Record<Exclude<Tier, ''>, { label: string; className: string }> = {
  T0: {
    label: 'T0 版本核心',
    className: 'bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-400/50 shadow-2xs',
  },
  T1: {
    label: 'T1 强力',
    className: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  T2: {
    label: 'T2 实用',
    className: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  T3: {
    label: 'T3 常规',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
  },
}

interface TierBadgeProps {
  tier: Tier
  compact?: boolean
}

export function TierBadge({ tier, compact = false }: TierBadgeProps) {
  if (!tier) return null
  const meta = TIER_META[tier]
  return (
    <span
      className={`inline-flex items-center rounded-full border font-bold tracking-tight whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      } ${meta.className}`}
    >
      {compact ? tier : meta.label}
    </span>
  )
}

export function getFactionIcon(faction: Faction, className = 'w-3.5 h-3.5') {
  switch (faction) {
    case 'goose':
      return <Feather className={className} />
    case 'duck':
      return <Flame className={className} />
    case 'neutral':
      return <Sparkles className={className} />
  }
}

interface FactionBadgeProps {
  faction: Faction
  compact?: boolean
}

export function FactionBadge({ faction, compact = false }: FactionBadgeProps) {
  const meta = FACTION_META[faction]
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-medium whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs'
      } ${meta.badgeClass}`}
    >
      {getFactionIcon(faction, 'w-3 h-3')}
      {compact ? meta.shortLabel : meta.label}
    </span>
  )
}

interface RoleAvatarProps {
  name: string
  faction: Faction
  avatarUrl?: string
  size?: 'sm' | 'md' | 'lg'
}

export function RoleAvatar({ name, faction, avatarUrl, size = 'md' }: RoleAvatarProps) {
  const meta = FACTION_META[faction]
  const sizeClass =
    size === 'sm'
      ? 'w-11 h-11 rounded-xl text-base'
      : size === 'lg'
        ? 'w-24 h-24 sm:w-28 sm:h-28 rounded-3xl text-4xl'
        : 'w-14 h-14 rounded-2xl text-xl'

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`${sizeClass} shrink-0 object-cover border border-white/80 shadow-sm bg-slate-100`}
        loading="lazy"
      />
    )
  }

  const firstChar = name.trim().slice(0, 1) || '？'
  return (
    <div
      className={`${sizeClass} shrink-0 bg-gradient-to-br ${meta.avatarGradient} text-white font-bold flex items-center justify-center shadow-sm select-none ring-2 ring-white/80`}
      aria-hidden="true"
    >
      {firstChar}
    </div>
  )
}
