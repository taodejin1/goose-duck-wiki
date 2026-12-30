export type Faction = 'goose' | 'duck' | 'neutral'

export type Tier = 'T0' | 'T1' | 'T2' | 'T3' | ''

export type SortOption = 'default' | 'rating_desc' | 'favorite_desc'

export interface Role {
  id: number
  slug: string
  name: string
  english_name: string
  faction: Faction
  tier: Tier
  pro_comment: string
  tags: string[]
  avatar_url: string
  summary: string
  skill_detail: string
  win_condition: string
  tips: string
  avg_rating: number
  rating_count: number
  favorite_count: number
  my_rating: number | null
  is_favorited: boolean
  created_at: string
  updated_at: string
}

export interface RoleListResponse {
  items: Role[]
  total: number
  favorite_total: number
}

export interface RolePayload {
  slug: string
  name: string
  english_name: string
  faction: Faction
  tier: Tier
  pro_comment: string
  tags: string[]
  avatar_url: string
  summary: string
  skill_detail: string
  win_condition: string
  tips: string
}
