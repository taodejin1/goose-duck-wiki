export type PlayerCount = 10 | 12 | 13 | 14 | 15

export const PLAYER_COUNTS: PlayerCount[] = [10, 12, 13, 14, 15]

export type SuspectAlignment = 'unknown' | 'confirmed_good' | 'goose' | 'duck' | 'neutral'

export type PlayerStatus = 'alive' | 'dead'

export type SoloLevel = 'none' | 'suspect_solo' | 'pure_solo'

export interface PlayerColor {
  id: number
  name: string
  bg: string
  ring: string
  text: string
  softBg: string
  border: string
}

export const PLAYER_COLORS: PlayerColor[] = [
  { id: 1, name: '正红', bg: '#ef4444', ring: '#fca5a5', text: '#ffffff', softBg: '#fef2f2', border: '#fecaca' },
  { id: 2, name: '亮橙', bg: '#f97316', ring: '#fdba74', text: '#ffffff', softBg: '#fff7ed', border: '#fed7aa' },
  { id: 3, name: '明黄', bg: '#eab308', ring: '#fde047', text: '#1e293b', softBg: '#fefce8', border: '#fef08a' },
  { id: 4, name: '青柠', bg: '#84cc16', ring: '#bef264', text: '#1e293b', softBg: '#f7fee7', border: '#d9f99d' },
  { id: 5, name: '翠绿', bg: '#10b981', ring: '#6ee7b7', text: '#ffffff', softBg: '#ecfdf5', border: '#a7f3d0' },
  { id: 6, name: '青蓝', bg: '#06b6d4', ring: '#67e8f9', text: '#ffffff', softBg: '#ecfeff', border: '#a5f3fc' },
  { id: 7, name: '宝蓝', bg: '#3b82f6', ring: '#93c5fd', text: '#ffffff', softBg: '#eff6ff', border: '#bfdbfe' },
  { id: 8, name: '靛蓝', bg: '#6366f1', ring: '#a5b4fc', text: '#ffffff', softBg: '#eef2ff', border: '#c7d2fe' },
  { id: 9, name: '亮紫', bg: '#8b5cf6', ring: '#c4b5fd', text: '#ffffff', softBg: '#f5f3ff', border: '#ddd6fe' },
  { id: 10, name: '洋红', bg: '#d946ef', ring: '#f0abfc', text: '#ffffff', softBg: '#fdf4ff', border: '#f5d0fe' },
  { id: 11, name: '粉红', bg: '#ec4899', ring: '#f9a8d4', text: '#ffffff', softBg: '#fdf2f8', border: '#fbcfe8' },
  { id: 12, name: '松石', bg: '#14b8a6', ring: '#5eead4', text: '#ffffff', softBg: '#f0fdfa', border: '#99f6e4' },
  { id: 13, name: '琥珀', bg: '#b45309', ring: '#fcd34d', text: '#ffffff', softBg: '#fffbeb', border: '#fde68a' },
  { id: 14, name: '岩灰', bg: '#64748b', ring: '#cbd5e1', text: '#ffffff', softBg: '#f8fafc', border: '#cbd5e1' },
  { id: 15, name: '曜黑', bg: '#1e293b', ring: '#94a3b8', text: '#ffffff', softBg: '#f1f5f9', border: '#cbd5e1' },
]

export function getPlayerColor(playerId: number): PlayerColor {
  const index = ((playerId - 1) % PLAYER_COLORS.length + PLAYER_COLORS.length) % PLAYER_COLORS.length
  return PLAYER_COLORS[index]
}

export interface PlayerRoundEntry {
  playerId: number
  groupedWith: number[]
  metWith: number[]
  note: string
  hasSpoken: boolean
}

export interface PlayerMeta {
  playerId: number
  status: PlayerStatus
  eliminatedRound: number | null
  alignment: SuspectAlignment
  claimedRoleSlug: string
  claimedRoleName: string
  hasKnife?: boolean
}

export interface BalloonPosition {
  x: number
  y: number
  pinned?: boolean
}

export interface TrackerRound {
  roundNumber: number
  frozen: boolean
  entries: Record<number, PlayerRoundEntry>
  positions: Record<number, BalloonPosition>
  frozenAt?: string
}

export interface TrackerState {
  playerCount: PlayerCount
  activeRoundIndex: number
  rounds: TrackerRound[]
  playersMeta: Record<number, PlayerMeta>
  selfPlayerId?: number | null
  showMeetLines: boolean
  showLabelsOnCanvas: boolean
}
