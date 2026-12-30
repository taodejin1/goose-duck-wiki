import { useDeferredValue, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Heart, Search, SlidersHorizontal, X } from 'lucide-react'
import type { Faction, Role, SortOption, Tier } from '../types/role'
import { fetchRoles } from '../lib/api'
import { FACTION_META } from '../components/FactionBadge'
import { RoleCard } from '../components/RoleCard'

interface HomePageProps {
  onFavoriteTotalChange: (count: number) => void
  onError: (message: string) => void
}

const FACTION_TABS: Array<{ key: Faction | 'all'; label: string }> = [
  { key: 'all', label: '全部阵营' },
  { key: 'goose', label: '鹅阵营' },
  { key: 'duck', label: '鸭阵营' },
  { key: 'neutral', label: '中立阵营' },
]

const TIER_TABS: Array<{ key: Tier | 'all'; label: string }> = [
  { key: 'all', label: '全部梯度' },
  { key: 'T0', label: 'T0' },
  { key: 'T1', label: 'T1' },
  { key: 'T2', label: 'T2' },
  { key: 'T3', label: 'T3' },
]

export function HomePage({ onFavoriteTotalChange, onError }: HomePageProps) {
  const [searchParams, setSearchParams] = useSearchParams()
  const [faction, setFaction] = useState<Faction | 'all'>('all')
  const [tier, setTier] = useState<Tier | 'all'>('all')
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [sort, setSort] = useState<SortOption>('rating_desc')
  const favoritesOnly = searchParams.get('favorites') === 'true'

  const [roles, setRoles] = useState<Role[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError(null)
    fetchRoles({
      faction,
      tier,
      q: deferredQuery,
      sort,
      favorites: favoritesOnly,
    })
      .then((res) => {
        if (!active) return
        setRoles(res.items)
        onFavoriteTotalChange(res.favorite_total)
      })
      .catch((err) => {
        if (!active) return
        setLoadError(err instanceof Error ? err.message : '加载角色列表失败')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [faction, tier, deferredQuery, sort, favoritesOnly, onFavoriteTotalChange])

  function toggleFavoritesOnly() {
    const next = new URLSearchParams(searchParams)
    if (favoritesOnly) {
      next.delete('favorites')
    } else {
      next.set('favorites', 'true')
    }
    setSearchParams(next)
  }

  function handleRoleUpdated(updated: Role, favoriteDelta: number) {
    setRoles((prev) => {
      if (favoritesOnly && !updated.is_favorited) {
        return prev.filter((item) => item.id !== updated.id)
      }
      return prev.map((item) => (item.id === updated.id ? updated : item))
    })
    fetchRoles({ favorites: false })
      .then((res) => onFavoriteTotalChange(res.favorite_total))
      .catch(() => {
        if (favoriteDelta !== 0) {
          // ignored: next refresh will sync
        }
      })
  }

  return (
    <div className="space-y-6">
      <title>{favoritesOnly ? '我的收藏 - 鹅鸭杀手游角色图鉴' : '鹅鸭杀手游角色图鉴'}</title>

      <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-8 shadow-xs">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-sky-100/70 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 h-40 w-40 rounded-full bg-rose-100/50 blur-2xl" />
        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
              {favoritesOnly ? '个人收藏清单（本地免登录持久保存）' : '全版本完整图鉴 · 含 2026 最新角色'}
            </span>
            <h1 className="mt-3 text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
              {favoritesOnly ? '我收藏的角色' : '鹅鸭杀手游角色图鉴'}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
              内置职业选手 / 高玩参考打星与全版本最新角色资料（含布谷鸟、巫医、喜鹊、剑士、清醒梦者等新角色），按 T0 → T3 强度梯度排列，免登录即可参与打星与收藏。
            </p>
          </div>
          {!loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800 whitespace-nowrap">
                当前显示 {roles.length} 个角色
              </span>
            </div>
          )}
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white/90 p-3.5 sm:p-4 shadow-xs backdrop-blur-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {FACTION_TABS.map((tab) => {
              const active = faction === tab.key
              const activeClass =
                tab.key === 'all'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : FACTION_META[tab.key].tabActiveClass
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFaction(tab.key)}
                  className={`rounded-full px-3.5 py-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                    active ? activeClass : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <button
            type="button"
            onClick={toggleFavoritesOnly}
            aria-pressed={favoritesOnly}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              favoritesOnly
                ? 'border-rose-300 bg-rose-50 text-rose-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Heart className={`h-4 w-4 ${favoritesOnly ? 'fill-rose-500 text-rose-500' : ''}`} />
            仅看我的收藏
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-slate-400">强度梯度：</span>
          {TIER_TABS.map((tab) => {
            const active = tier === tab.key
            const activeClass =
              tab.key === 'T0'
                ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs'
                : tab.key === 'T1'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : tab.key === 'T2'
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'bg-slate-800 text-white shadow-xs'
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setTier(tab.key)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-all cursor-pointer ${
                  active ? activeClass : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索角色名、英文名、标签、技能或高玩评价..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="清空搜索词"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <label className="relative inline-flex items-center shrink-0">
            <SlidersHorizontal className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortOption)}
              aria-label="排序方式"
              className="w-full sm:w-44 rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-9 pr-3 text-sm font-medium text-slate-700 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            >
              <option value="rating_desc">强度评分最高</option>
              <option value="default">默认排序</option>
              <option value="favorite_desc">收藏人数最多</option>
            </select>
          </label>
        </div>
      </section>

      {loadError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-700">
          <p className="font-semibold">加载失败：{loadError}</p>
          <button
            type="button"
            onClick={() => setFaction((prev) => prev)}
            className="mt-3 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
          >
            请确认后端服务已启动后刷新重试
          </button>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="h-48 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-4"
            >
              <div className="flex items-center gap-3">
                <div className="h-14 w-14 rounded-2xl bg-slate-200" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-24 rounded bg-slate-200" />
                  <div className="h-3 w-16 rounded bg-slate-100" />
                </div>
              </div>
              <div className="mt-4 h-3 w-full rounded bg-slate-100" />
              <div className="mt-2 h-3 w-2/3 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : roles.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/80 px-6 py-16 text-center">
          <p className="text-base font-bold text-slate-800">
            {favoritesOnly ? '还没有收藏任何角色' : '没有找到匹配的角色'}
          </p>
          <p className="mt-1.5 text-sm text-slate-500">
            {favoritesOnly
              ? '回到图鉴首页点击卡片右上角的爱心即可加入收藏。'
              : '试试切换阵营、梯度筛选或调整搜索关键词。'}
          </p>
          {(favoritesOnly || faction !== 'all' || tier !== 'all' || query) && (
            <button
              type="button"
              onClick={() => {
                setFaction('all')
                setTier('all')
                setQuery('')
                if (favoritesOnly) toggleFavoritesOnly()
              }}
              className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              查看全部角色
            </button>
          )}
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {roles.map((role) => (
            <RoleCard
              key={role.id}
              role={role}
              onUpdated={handleRoleUpdated}
              onError={onError}
            />
          ))}
        </section>
      )}
    </div>
  )
}
