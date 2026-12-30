import { useActionState, useState } from 'react'
import { Loader2, Upload, X } from 'lucide-react'
import type { Faction, Role, RolePayload, Tier } from '../types/role'
import { createAdminRole, updateAdminRole, uploadAdminAvatar } from '../lib/api'
import { RoleAvatar } from './FactionBadge'

interface RoleFormModalProps {
  role: Role | null
  adminToken: string
  onClose: () => void
  onSaved: (saved: Role, isNew: boolean) => void
}

interface FormState {
  error: string | null
}

export function RoleFormModal({ role, adminToken, onClose, onSaved }: RoleFormModalProps) {
  const isEditing = role !== null
  const [name, setName] = useState(role?.name ?? '')
  const [slug, setSlug] = useState(role?.slug ?? '')
  const [englishName, setEnglishName] = useState(role?.english_name ?? '')
  const [faction, setFaction] = useState<Faction>(role?.faction ?? 'goose')
  const [tier, setTier] = useState<Tier>(role?.tier ?? '')
  const [proComment, setProComment] = useState(role?.pro_comment ?? '')
  const [tagsText, setTagsText] = useState(role?.tags.join(', ') ?? '')
  const [avatarUrl, setAvatarUrl] = useState(role?.avatar_url ?? '')
  const [summary, setSummary] = useState(role?.summary ?? '')
  const [skillDetail, setSkillDetail] = useState(role?.skill_detail ?? '')
  const [winCondition, setWinCondition] = useState(role?.win_condition ?? '')
  const [tips, setTips] = useState(role?.tips ?? '')
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const [formState, formAction, isSubmitting] = useActionState<FormState, FormData>(
    async (_prev, _formData) => {
      const normalizedSlug = slug.trim().toLowerCase()
      const tags = tagsText
        .split(/[,，]/)
        .map((t) => t.trim())
        .filter(Boolean)

      if (!name.trim()) return { error: '请输入角色中文名称' }
      if (!/^[a-z0-9-]+$/.test(normalizedSlug)) {
        return { error: 'slug 只能包含小写字母、数字和短横线（例如：canadian-goose）' }
      }
      if (!summary.trim()) return { error: '请输入一句话简介' }
      if (!skillDetail.trim()) return { error: '请输入技能机制说明' }
      if (!winCondition.trim()) return { error: '请输入获胜条件' }

      const payload: RolePayload = {
        slug: normalizedSlug,
        name: name.trim(),
        english_name: englishName.trim(),
        faction,
        tier,
        pro_comment: proComment.trim(),
        tags,
        avatar_url: avatarUrl.trim(),
        summary: summary.trim(),
        skill_detail: skillDetail.trim(),
        win_condition: winCondition.trim(),
        tips: tips.trim(),
      }

      try {
        const saved = isEditing
          ? await updateAdminRole(role.id, payload, adminToken)
          : await createAdminRole(payload, adminToken)
        onSaved(saved, !isEditing)
        return { error: null }
      } catch (err) {
        return { error: err instanceof Error ? err.message : '保存角色失败，请重试' }
      }
    },
    { error: null },
  )

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setUploadError(null)
    if (file.size > 2 * 1024 * 1024) {
      setUploadError('图片大小不能超过 2MB')
      return
    }
    setUploading(true)
    try {
      const res = await uploadAdminAvatar(file, adminToken)
      setAvatarUrl(res.url)
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : '上传头像失败')
    } finally {
      setUploading(false)
    }
  }

  const inputClass =
    'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-6 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="role-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-6">
          <div>
            <h2 id="role-modal-title" className="text-lg font-bold text-slate-900">
              {isEditing ? `编辑角色：${role.name}` : '新增角色'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">支持上传 PNG / JPG / WebP / GIF 头像（≤ 2MB）</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form action={formAction} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6 space-y-4">
            {formState.error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {formState.error}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
              <RoleAvatar name={name || '新'} faction={faction} avatarUrl={avatarUrl} size="md" />
              <div className="flex-1 space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer">
                    {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                    {uploading ? '上传中...' : '上传本地头像'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="sr-only"
                      disabled={uploading}
                      onChange={handleFileChange}
                    />
                  </label>
                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl('')}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      清空图片
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="也可直接填入图片 URL（留空则显示阵营首字徽章）"
                  className={inputClass}
                />
                {uploadError && <p className="text-xs text-rose-600">{uploadError}</p>}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  角色中文名 <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：侦探"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  唯一标识 slug <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="例如：detective"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">英文名</label>
                <input
                  type="text"
                  value={englishName}
                  onChange={(e) => setEnglishName(e.target.value)}
                  placeholder="例如：Detective"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  所属阵营 <span className="text-rose-500">*</span>
                </label>
                <select
                  value={faction}
                  onChange={(e) => setFaction(e.target.value as Faction)}
                  className={inputClass}
                >
                  <option value="goose">鹅阵营（Goose）</option>
                  <option value="duck">鸭阵营（Duck）</option>
                  <option value="neutral">中立阵营（Neutral）</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">强度梯度</label>
                <select
                  value={tier}
                  onChange={(e) => setTier(e.target.value as Tier)}
                  className={inputClass}
                >
                  <option value="">暂未评级</option>
                  <option value="T0">T0 版本核心</option>
                  <option value="T1">T1 强力</option>
                  <option value="T2">T2 实用</option>
                  <option value="T3">T3 常规</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  定位标签（用逗号分隔）
                </label>
                <input
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="例如：信息位, 查验身份, 新手友好"
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                高玩 / 职业参考评价
              </label>
              <textarea
                rows={2}
                value={proComment}
                onChange={(e) => setProComment(e.target.value)}
                placeholder="选填：简述该角色在高玩/职业对局中的定位与强弱原因..."
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                一句话简介 <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="简明概括角色特点"
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                技能机制与冷却 <span className="text-rose-500">*</span>
              </label>
              <textarea
                required
                rows={4}
                value={skillDetail}
                onChange={(e) => setSkillDetail(e.target.value)}
                placeholder="详细说明技能效果、冷却时间与限制条件..."
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                获胜条件 <span className="text-rose-500">*</span>
              </label>
              <textarea
                required
                rows={2}
                value={winCondition}
                onChange={(e) => setWinCondition(e.target.value)}
                placeholder="说明该角色如何获胜..."
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                实战技巧与克制提示
              </label>
              <textarea
                rows={3}
                value={tips}
                onChange={(e) => setTips(e.target.value)}
                placeholder="选填：实用打法、搭配与防针对建议..."
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 sm:px-6">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isSubmitting || uploading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEditing ? '保存修改' : '确认创建'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
