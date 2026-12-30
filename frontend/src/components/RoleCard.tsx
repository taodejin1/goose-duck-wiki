import { useOptimistic, useTransition } from 'react'
import { Link } from 'react-router-dom'
import { Heart, Star } from 'lucide-react'
import type { Role } from '../types/role'
import { addFavorite, removeFavorite } from '../lib/api'
import { FACTION_META, FactionBadge, RoleAvatar, TierBadge } from './FactionBadge'

interface RoleCardProps {
  role: Role
  onUpdated: (role: Role, favoriteDelta: number) => void
  onError: (message: string) => void
}

export function RoleCard({ role, onUpdated, onError }: RoleCardProps) {
  const [isPending, startTransition] = useTransition()
  const [optimisticRole, setOptimisticRole] = useOptimistic(
    role,
    (current: Role, nextFavorited: boolean) => ({
      ...current,
      is_favorited: nextFavorited,
      favorite_count: Math.max(0, current.favorite_count + (nextFavorited ? 1 : -1)),
    }),
  )

  const meta = FACTION_META[optimisticRole.faction]

  function handleToggleFavorite(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault()
    e.stopPropagation()
    if (isPending) return

    const next = !optimisticRole.is_favorited
    const delta = next ? 1 : -1
    startTransition(async () => {
      setOptimisticRole(next)
      try {
        const updated = next ? await addFavorite(role.id) : await removeFavorite(role.id)
        onUpdated(updated, delta)
      } catch (err) {
        onError(err instanceof Error ? err.message : '操作收藏失败，请稍后重试')
      }
    })
  }

  return (
    <Link
      to={`/roles/${role.slug}`}
      className={`group relative flex flex-col rounded-2xl border bg-gradient-to-b ${meta.surfaceTint} ${meta.borderAccent} p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <RoleAvatar
            name={optimisticRole.name}
            faction={optimisticRole.faction}
            avatarUrl={optimisticRole.avatar_url}
            size="md"
          />
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold text-slate-900 group-hover:text-slate-950">
              {optimisticRole.name}
            </h3>
            {optimisticRole.english_name && (
              <p className="truncate text-xs text-slate-500">{optimisticRole.english_name}</p>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              <FactionBadge faction={optimisticRole.faction} compact />
              <TierBadge tier={optimisticRole.tier} compact />
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleFavorite}
          aria-label={optimisticRole.is_favorited ? `取消收藏${optimisticRole.name}` : `收藏${optimisticRole.name}`}
          aria-pressed={optimisticRole.is_favorited}
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all active:scale-90 cursor-pointer ${
            optimisticRole.is_favorited
              ? 'border-rose-200 bg-rose-50 text-rose-500'
              : 'border-slate-200/80 bg-white/90 text-slate-400 hover:border-rose-200 hover:bg-rose-50/70 hover:text-rose-500'
          }`}
        >
          <Heart className={`h-4 w-4 ${optimisticRole.is_favorited ? 'fill-rose-500' : ''}`} />
        </button>
      </div>

      <p className="mt-3 line-clamp-2 flex-1 text-sm leading-relaxed text-slate-600">
        {optimisticRole.summary}
      </p>

      {optimisticRole.tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {optimisticRole.tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="rounded-md bg-white/90 border border-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-600"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      <div className="mt-4 flex items-center justify-between border-t border-slate-200/60 pt-3 text-xs">
        <div className="flex items-center gap-1.5 text-slate-700">
          <Star className={`h-4 w-4 ${optimisticRole.rating_count > 0 ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
          <span className="font-semibold text-slate-900">
            {optimisticRole.rating_count > 0 ? optimisticRole.avg_rating.toFixed(1) : '暂无'}
          </span>
          <span className="text-slate-400">
            ({optimisticRole.rating_count}人)
          </span>
          {optimisticRole.my_rating !== null && (
            <span className="ml-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 border border-amber-200/70">
              我{optimisticRole.my_rating}★
            </span>
          )}
        </div>

        <span className="inline-flex items-center gap-1 text-slate-500">
          <Heart className={`h-3.5 w-3.5 ${optimisticRole.favorite_count > 0 ? 'text-rose-400' : 'text-slate-300'}`} />
          {optimisticRole.favorite_count}
        </span>
      </div>
    </Link>
  )
}
