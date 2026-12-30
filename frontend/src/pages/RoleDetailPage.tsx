import { useEffect, useOptimistic, useState, useTransition } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Award, Heart, Lightbulb, RotateCcw, Sparkles, Star, Trophy, Zap } from 'lucide-react'
import type { Role } from '../types/role'
import { addFavorite, clearRating, fetchRole, fetchRoles, removeFavorite, submitRating } from '../lib/api'
import { FACTION_META, FactionBadge, RoleAvatar, TierBadge } from '../components/FactionBadge'
import { StarRating } from '../components/StarRating'

interface RoleDetailPageProps {
  onFavoriteTotalChange: (count: number) => void
  onError: (message: string) => void
  onSuccess: (message: string) => void
}

type OptimisticAction =
  | { type: 'favorite'; next: boolean }
  | { type: 'rating'; score: number | null }

function applyOptimistic(current: Role, action: OptimisticAction): Role {
  if (action.type === 'favorite') {
    return {
      ...current,
      is_favorited: action.next,
      favorite_count: Math.max(0, current.favorite_count + (action.next ? 1 : -1)),
    }
  }
  const prevScore = current.my_rating
  const totalSum = current.avg_rating * current.rating_count
  if (action.score === null) {
    if (prevScore === null) return current
    const nextCount = Math.max(0, current.rating_count - 1)
    const nextAvg = nextCount === 0 ? 0 : Math.max(0, (totalSum - prevScore) / nextCount)
    return {
      ...current,
      my_rating: null,
      rating_count: nextCount,
      avg_rating: Number(nextAvg.toFixed(2)),
    }
  }
  if (prevScore === null) {
    const nextCount = current.rating_count + 1
    const nextAvg = (totalSum + action.score) / nextCount
    return {
      ...current,
      my_rating: action.score,
      rating_count: nextCount,
      avg_rating: Number(nextAvg.toFixed(2)),
    }
  }
  const nextAvg = current.rating_count > 0 ? (totalSum - prevScore + action.score) / current.rating_count : action.score
  return {
    ...current,
    my_rating: action.score,
    avg_rating: Number(nextAvg.toFixed(2)),
  }
}

export function RoleDetailPage({ onFavoriteTotalChange, onError, onSuccess }: RoleDetailPageProps) {
  const { id } = useParams<{ id: string }>()
  const [role, setRole] = useState<Role | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let active = true
    setLoading(true)
    setLoadError(null)
    fetchRole(id)
      .then((data) => {
        if (active) setRole(data)
      })
      .catch((err) => {
        if (active) setLoadError(err instanceof Error ? err.message : '未找到该角色')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id])

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-9 w-28 animate-pulse rounded-xl bg-slate-200" />
        <div className="h-44 animate-pulse rounded-3xl bg-white border border-slate-200" />
        <div className="h-36 animate-pulse rounded-3xl bg-white border border-slate-200" />
        <div className="h-56 animate-pulse rounded-3xl bg-white border border-slate-200" />
      </div>
    )
  }

  if (loadError || !role) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center">
        <title>角色未找到 - 鹅鸭杀手游图鉴</title>
        <p className="text-lg font-bold text-slate-900">{loadError ?? '角色不存在'}</p>
        <Link
          to="/"
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          返回角色图鉴
        </Link>
      </div>
    )
  }

  return (
    <RoleDetailContent
      role={role}
      onRoleChange={setRole}
      onFavoriteTotalChange={onFavoriteTotalChange}
      onError={onError}
      onSuccess={onSuccess}
    />
  )
}

interface RoleDetailContentProps {
  role: Role
  onRoleChange: (next: Role) => void
  onFavoriteTotalChange: (count: number) => void
  onError: (message: string) => void
  onSuccess: (message: string) => void
}

function RoleDetailContent({
  role,
  onRoleChange,
  onFavoriteTotalChange,
  onError,
  onSuccess,
}: RoleDetailContentProps) {
  const [isPending, startTransition] = useTransition()
  const [optimisticRole, dispatchOptimistic] = useOptimistic(role, applyOptimistic)
  const meta = FACTION_META[optimisticRole.faction]

  function syncFavoriteTotal() {
    fetchRoles({ favorites: false })
      .then((res) => onFavoriteTotalChange(res.favorite_total))
      .catch(() => undefined)
  }

  function handleToggleFavorite() {
    if (isPending) return
    const next = !optimisticRole.is_favorited
    startTransition(async () => {
      dispatchOptimistic({ type: 'favorite', next })
      try {
        const updated = next ? await addFavorite(role.id) : await removeFavorite(role.id)
        onRoleChange(updated)
        syncFavoriteTotal()
        onSuccess(next ? `已收藏「${role.name}」` : `已取消收藏「${role.name}」`)
      } catch (err) {
        onError(err instanceof Error ? err.message : '操作收藏失败')
      }
    })
  }

  function handleRate(score: number) {
    if (isPending) return
    startTransition(async () => {
      dispatchOptimistic({ type: 'rating', score })
      try {
        const updated = await submitRating(role.id, score)
        onRoleChange(updated)
        onSuccess(`已为「${role.name}」评分 ${score} 星`)
      } catch (err) {
        onError(err instanceof Error ? err.message : '提交评分失败')
      }
    })
  }

  function handleClearRating() {
    if (isPending || optimisticRole.my_rating === null) return
    startTransition(async () => {
      dispatchOptimistic({ type: 'rating', score: null })
      try {
        const updated = await clearRating(role.id)
        onRoleChange(updated)
        onSuccess('已清除我的评分')
      } catch (err) {
        onError(err instanceof Error ? err.message : '清除评分失败')
      }
    })
  }

  return (
    <div className="space-y-5">
      <title>{`${optimisticRole.name} - 鹅鸭杀手游图鉴`}</title>

      <div className="flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 shadow-2xs"
        >
          <ArrowLeft className="h-4 w-4" />
          返回图鉴
        </Link>
      </div>

      <section className={`rounded-3xl border bg-gradient-to-br ${meta.surfaceTint} ${meta.borderAccent} p-6 sm:p-8 shadow-xs`}>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5">
            <RoleAvatar
              name={optimisticRole.name}
              faction={optimisticRole.faction}
              avatarUrl={optimisticRole.avatar_url}
              size="lg"
            />
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <FactionBadge faction={optimisticRole.faction} />
                <TierBadge tier={optimisticRole.tier} />
                {optimisticRole.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-slate-200 bg-white/90 px-2.5 py-0.5 text-xs font-medium text-slate-600"
                  >
                    {tag}
                  </span>
                ))}
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
                {optimisticRole.name}
              </h1>
              {optimisticRole.english_name && (
                <p className="text-sm font-medium text-slate-500">{optimisticRole.english_name}</p>
              )}
              <p className="max-w-2xl text-sm sm:text-base leading-relaxed text-slate-700">
                {optimisticRole.summary}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleFavorite}
            aria-pressed={optimisticRole.is_favorited}
            className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl border px-5 py-3 text-sm font-semibold transition-all active:scale-95 cursor-pointer ${
              optimisticRole.is_favorited
                ? 'border-rose-300 bg-rose-500 text-white shadow-sm shadow-rose-500/20 hover:bg-rose-600'
                : 'border-slate-200 bg-white text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600'
            }`}
          >
            <Heart className={`h-4 w-4 ${optimisticRole.is_favorited ? 'fill-white' : ''}`} />
            <span>{optimisticRole.is_favorited ? '已收藏' : '收藏角色'}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                optimisticRole.is_favorited ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {optimisticRole.favorite_count}
            </span>
          </button>
        </div>
      </section>

      <section className="rounded-3xl border border-amber-200/80 bg-gradient-to-r from-amber-50/70 via-white to-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-amber-100/90 text-amber-800 border border-amber-200">
              <span className="text-2xl font-black leading-none">
                {optimisticRole.rating_count > 0 ? optimisticRole.avg_rating.toFixed(1) : '--'}
              </span>
              <span className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-semibold">
                <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                均分
              </span>
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">角色强度评分</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {optimisticRole.rating_count > 0
                  ? `已有 ${optimisticRole.rating_count} 位玩家 / 评测参与评分`
                  : '还没有人评分，快来打第一颗星吧'}
              </p>
              <div className="mt-1.5">
                <StarRating value={optimisticRole.avg_rating} size="sm" />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 border-t border-amber-200/60 pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-6">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-600">
                {optimisticRole.my_rating !== null ? `我打了 ${optimisticRole.my_rating} 星（点击可修改）` : '给这个角色强度打星：'}
              </span>
              {optimisticRole.my_rating !== null && (
                <button
                  type="button"
                  onClick={handleClearRating}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  清除
                </button>
              )}
            </div>
            <StarRating
              value={optimisticRole.my_rating ?? 0}
              interactive
              onSelect={handleRate}
              disabled={isPending}
              size="lg"
            />
          </div>
        </div>

        {optimisticRole.pro_comment && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200/70 bg-amber-50/75 px-4 py-3 text-sm text-amber-950">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700">
              <Award className="h-4 w-4" />
            </span>
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-amber-800">高玩 / 职业环境评价</span>
                <span className="text-[11px] text-amber-700/80">默认基准分为 5 位高玩/职业视角参考打星，会随玩家评分实时加权</span>
              </div>
              <p className="leading-relaxed text-amber-950/90">{optimisticRole.pro_comment}</p>
            </div>
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <article className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs md:col-span-2">
          <div className="flex items-center gap-2 text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <Zap className="h-4 w-4" />
            </span>
            <h2 className="text-lg font-bold">技能机制</h2>
          </div>
          <p className="mt-3 whitespace-pre-line text-sm sm:text-base leading-7 text-slate-700">
            {optimisticRole.skill_detail}
          </p>
        </article>

        <article className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2 text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Trophy className="h-4 w-4" />
            </span>
            <h2 className="text-lg font-bold">获胜条件</h2>
          </div>
          <p className="mt-3 whitespace-pre-line text-sm sm:text-base leading-7 text-slate-700">
            {optimisticRole.win_condition}
          </p>
        </article>

        <article className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2 text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
              <Lightbulb className="h-4 w-4" />
            </span>
            <h2 className="text-lg font-bold">实战技巧与克制提示</h2>
          </div>
          <p className="mt-3 whitespace-pre-line text-sm sm:text-base leading-7 text-slate-700">
            {optimisticRole.tips || (
              <span className="inline-flex items-center gap-1 text-slate-400">
                <Sparkles className="h-4 w-4" />
                暂无补充技巧，可在后台管理页随时完善。
              </span>
            )}
          </p>
        </article>
      </section>
    </div>
  )
}
