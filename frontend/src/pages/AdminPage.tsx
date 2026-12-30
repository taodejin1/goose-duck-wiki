import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink, KeyRound, Lock, Pencil, Plus, Search, ShieldCheck, Star, Trash2 } from 'lucide-react'
import type { Faction, Role } from '../types/role'
import { deleteAdminRole, fetchRoles, verifyAdminToken } from '../lib/api'
import { getStoredAdminToken, setStoredAdminToken } from '../lib/visitor'
import { FactionBadge, RoleAvatar, TierBadge } from '../components/FactionBadge'
import { RoleFormModal } from '../components/RoleFormModal'

interface AdminPageProps {
  onSuccess: (message: string) => void
  onError: (message: string) => void
}

export function AdminPage({ onSuccess, onError }: AdminPageProps) {
  const [token, setToken] = useState(() => getStoredAdminToken())
  const [verified, setVerified] = useState(false)
  const [checking, setChecking] = useState(Boolean(getStoredAdminToken()))
  const [tokenInput, setTokenInput] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)

  const [roles, setRoles] = useState<Role[]>([])
  const [loadingRoles, setLoadingRoles] = useState(false)
  const [factionFilter, setFactionFilter] = useState<Faction | 'all'>('all')
  const [searchQuery, setSearchQuery] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingRole, setEditingRole] = useState<Role | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)

  useEffect(() => {
    if (!token) {
      setChecking(false)
      return
    }
    let active = true
    setChecking(true)
    verifyAdminToken(token)
      .then(() => {
        if (active) setVerified(true)
      })
      .catch(() => {
        if (!active) return
        setStoredAdminToken('')
        setToken('')
        setVerified(false)
      })
      .finally(() => {
        if (active) setChecking(false)
      })
    return () => {
      active = false
    }
  }, [token])

  async function loadRoles() {
    setLoadingRoles(true)
    try {
      const res = await fetchRoles({ faction: 'all', sort: 'rating_desc' })
      setRoles(res.items)
    } catch (err) {
      onError(err instanceof Error ? err.message : '加载角色列表失败')
    } finally {
      setLoadingRoles(false)
    }
  }

  useEffect(() => {
    if (verified) {
      void loadRoles()
    }
  }, [verified])

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault()
    setAuthError(null)
    const candidate = tokenInput.trim()
    if (!candidate) {
      setAuthError('请输入管理员口令')
      return
    }
    setChecking(true)
    try {
      await verifyAdminToken(candidate)
      setStoredAdminToken(candidate)
      setToken(candidate)
      setVerified(true)
      setTokenInput('')
      onSuccess('已进入后台管理模式')
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : '口令验证失败')
    } finally {
      setChecking(false)
    }
  }

  function handleLock() {
    setStoredAdminToken('')
    setToken('')
    setVerified(false)
    setRoles([])
    onSuccess('已锁定并退出后台')
  }

  async function handleDelete(role: Role) {
    try {
      await deleteAdminRole(role.id, token)
      setRoles((prev) => prev.filter((item) => item.id !== role.id))
      setConfirmDeleteId(null)
      onSuccess(`已删除角色「${role.name}」`)
    } catch (err) {
      onError(err instanceof Error ? err.message : '删除角色失败')
    }
  }

  const filteredRoles = roles.filter((role) => {
    if (factionFilter !== 'all' && role.faction !== factionFilter) return false
    const q = searchQuery.trim().toLowerCase()
    if (!q) return true
    return (
      role.name.toLowerCase().includes(q) ||
      role.english_name.toLowerCase().includes(q) ||
      role.slug.toLowerCase().includes(q)
    )
  })

  if (checking) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-xs">
        <title>后台管理 - 鹅鸭杀手游图鉴</title>
        <p className="text-sm text-slate-500">正在校验管理口令...</p>
      </div>
    )
  }

  if (!verified) {
    return (
      <div className="mx-auto max-w-md py-8 sm:py-14">
        <title>后台管理验证 - 鹅鸭杀手游图鉴</title>
        <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white">
            <KeyRound className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-black text-slate-900">简易后台管理</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            请输入后端环境变量 <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-800">ADMIN_TOKEN</code> 配置的管理口令以新增、编辑或删除角色资料。
          </p>

          <form onSubmit={handleUnlock} className="mt-5 space-y-3">
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="输入管理口令（本地默认 dev-admin-123）"
              autoComplete="current-password"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
            {authError && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {authError}
              </p>
            )}
            <button
              type="submit"
              className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              解锁进入后台
            </button>
          </form>

          <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
            提示：口令仅保存在当前浏览器标签页的 <code className="font-mono">sessionStorage</code> 中，关闭标签页即失效。
          </p>
        </div>
      </div>
    )
  }

  const gooseCount = roles.filter((r) => r.faction === 'goose').length
  const duckCount = roles.filter((r) => r.faction === 'duck').length
  const neutralCount = roles.filter((r) => r.faction === 'neutral').length

  return (
    <div className="space-y-5">
      <title>角色管理后台 - 鹅鸭杀手游图鉴</title>

      <section className="flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6 shadow-xs">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            已验证管理员权限
          </div>
          <h1 className="mt-2 text-2xl font-black text-slate-900">角色资料管理</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingRole(null)
              setModalOpen(true)
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            新增角色
          </button>
          <button
            type="button"
            onClick={handleLock}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Lock className="h-4 w-4" />
            锁定退出
          </button>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <p className="text-xs text-slate-500">角色总数</p>
          <p className="mt-1 text-2xl font-black text-slate-900">{roles.length}</p>
        </div>
        <div className="rounded-2xl border border-sky-200/80 bg-sky-50/60 p-4">
          <p className="text-xs text-sky-700">鹅阵营</p>
          <p className="mt-1 text-2xl font-black text-sky-900">{gooseCount}</p>
        </div>
        <div className="rounded-2xl border border-rose-200/80 bg-rose-50/60 p-4">
          <p className="text-xs text-rose-700">鸭阵营</p>
          <p className="mt-1 text-2xl font-black text-rose-900">{duckCount}</p>
        </div>
        <div className="rounded-2xl border border-violet-200/80 bg-violet-50/60 p-4">
          <p className="text-xs text-violet-700">中立阵营</p>
          <p className="mt-1 text-2xl font-black text-violet-900">{neutralCount}</p>
        </div>
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="筛选名称、英文名或 slug..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'goose', 'duck', 'neutral'] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setFactionFilter(item)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  factionFilter === item
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {item === 'all' ? '全部' : item === 'goose' ? '鹅' : item === 'duck' ? '鸭' : '中立'}
              </button>
            ))}
          </div>
        </div>

        {loadingRoles ? (
          <div className="p-10 text-center text-sm text-slate-500">正在加载角色数据...</div>
        ) : filteredRoles.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">没有符合筛选条件的角色。</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredRoles.map((role) => (
              <div
                key={role.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <RoleAvatar name={role.name} faction={role.faction} avatarUrl={role.avatar_url} size="sm" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">{role.name}</span>
                      <FactionBadge faction={role.faction} compact />
                      <TierBadge tier={role.tier} compact />
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">
                        {role.slug}
                      </code>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">{role.summary}</p>
                    <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                        {role.rating_count > 0 ? `${role.avg_rating.toFixed(1)}（${role.rating_count}人）` : '暂无评分'}
                      </span>
                      <span>收藏 {role.favorite_count}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                  <Link
                    to={`/roles/${role.slug}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-slate-900"
                    title="前台查看"
                    aria-label={`查看${role.name}`}
                  >
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingRole(role)
                      setModalOpen(true)
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    编辑
                  </button>
                  {confirmDeleteId === role.id ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleDelete(role)}
                        className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                      >
                        确认删除
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(role.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {modalOpen && (
        <RoleFormModal
          role={editingRole}
          adminToken={token}
          onClose={() => setModalOpen(false)}
          onSaved={(saved, isNew) => {
            setRoles((prev) =>
              isNew ? [...prev, saved] : prev.map((item) => (item.id === saved.id ? saved : item)),
            )
            setModalOpen(false)
            onSuccess(isNew ? `已创建角色「${saved.name}」` : `已保存「${saved.name}」的修改`)
          }}
        />
      )}
    </div>
  )
}
