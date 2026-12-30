import type { Faction, Role, RoleListResponse, RolePayload, SortOption, Tier } from '../types/role'
import { getVisitorId } from './visitor'

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function request<T>(path: string, init: RequestInit = {}, adminToken?: string): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('X-Visitor-Id', getVisitorId())
  if (adminToken) {
    headers.set('X-Admin-Token', adminToken)
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const res = await fetch(path, {
    ...init,
    headers,
  })

  if (!res.ok) {
    let message = `请求失败（${res.status}）`
    try {
      const data = (await res.json()) as { error?: string }
      if (data?.error) {
        message = data.error
      }
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(message, res.status)
  }

  return (await res.json()) as T
}

export interface ListRolesParams {
  faction?: Faction | 'all'
  tier?: Tier | 'all'
  q?: string
  sort?: SortOption
  favorites?: boolean
}

export function fetchRoles(params: ListRolesParams = {}): Promise<RoleListResponse> {
  const search = new URLSearchParams()
  if (params.faction && params.faction !== 'all') {
    search.set('faction', params.faction)
  }
  if (params.tier && params.tier !== 'all') {
    search.set('tier', params.tier)
  }
  if (params.q?.trim()) {
    search.set('q', params.q.trim())
  }
  if (params.sort && params.sort !== 'default') {
    search.set('sort', params.sort)
  }
  if (params.favorites) {
    search.set('favorites', 'true')
  }
  const qs = search.toString()
  return request<RoleListResponse>(qs ? `/api/roles?${qs}` : '/api/roles')
}

export function fetchRole(idOrSlug: string): Promise<Role> {
  return request<Role>(`/api/roles/${encodeURIComponent(idOrSlug)}`)
}

export function submitRating(idOrSlug: string | number, score: number): Promise<Role> {
  return request<Role>(`/api/roles/${encodeURIComponent(String(idOrSlug))}/rating`, {
    method: 'PUT',
    body: JSON.stringify({ score }),
  })
}

export function clearRating(idOrSlug: string | number): Promise<Role> {
  return request<Role>(`/api/roles/${encodeURIComponent(String(idOrSlug))}/rating`, {
    method: 'DELETE',
  })
}

export function addFavorite(idOrSlug: string | number): Promise<Role> {
  return request<Role>(`/api/roles/${encodeURIComponent(String(idOrSlug))}/favorite`, {
    method: 'POST',
  })
}

export function removeFavorite(idOrSlug: string | number): Promise<Role> {
  return request<Role>(`/api/roles/${encodeURIComponent(String(idOrSlug))}/favorite`, {
    method: 'DELETE',
  })
}

export function verifyAdminToken(token: string): Promise<{ valid: boolean }> {
  return request<{ valid: boolean }>('/api/admin/verify', { method: 'GET' }, token)
}

export function createAdminRole(payload: RolePayload, token: string): Promise<Role> {
  return request<Role>(
    '/api/admin/roles',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function updateAdminRole(id: number, payload: RolePayload, token: string): Promise<Role> {
  return request<Role>(
    `/api/admin/roles/${id}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function deleteAdminRole(id: number, token: string): Promise<{ deleted: boolean; id: number }> {
  return request<{ deleted: boolean; id: number }>(
    `/api/admin/roles/${id}`,
    {
      method: 'DELETE',
    },
    token,
  )
}

export function uploadAdminAvatar(file: File, token: string): Promise<{ url: string }> {
  const formData = new FormData()
  formData.append('file', file)
  return request<{ url: string }>(
    '/api/admin/upload',
    {
      method: 'POST',
      body: formData,
    },
    token,
  )
}
