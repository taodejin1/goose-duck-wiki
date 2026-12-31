import type { PlayerCount } from '../types/tracker'
import type { Role } from '../types/role'

/**
 * 10/12 人常规经典板子常用核心角色顺序（31 个），按日常对局真实出现频率从高到低排列。
 * 13 人及 13 人以上默认开放全职业池（86 个），其余扩展角色排在核心池之后按强度降序排列。
 */
export const STANDARD_ROLE_ORDER: readonly string[] = [
  // T0 几乎每局必带的核心位（鹅/鸭/中立）
  'canadian-goose', // 加拿大鹅
  'sheriff',        // 警长
  'assassin',       // 刺客
  'professional',   // 专业杀手
  'pelican',        // 鹈鹕
  'dodo',           // 呆呆鸟
  // T1 高频标配位
  'goose',          // 大白鹅
  'vigilante',      // 正义使者
  'morphling',      // 变形者
  'medium',         // 通灵者
  'celebrity',      // 网红
  'falcon',         // 猎鹰
  'identity-thief', // 身份窃贼
  'gravy',          // 肉汁
  'pigeon',         // 鸽子
  // T2 常见轮换位
  'engineer',       // 工程师
  'cannibal',       // 食鸟鸭
  'birdwatcher',    // 观鸟者
  'silencer',       // 静音者
  'invisible',      // 隐形鸭
  'detective',      // 侦探
  'vulture',        // 秃鹫
  'spy',            // 间谍
  'mortician',      // 殡仪员
  'duck',           // 普通鸭
  // T3 常规补充/趣味位
  'mimic',          // 模仿者
  'demolitionist',  // 爆炸王
  'bodyguard',      // 保镖
  'cuckoo',         // 布谷鸟
  'undertaker',     // 承办丧葬者
  'party-duck',     // 派对狂
]

export const STANDARD_ROLE_SLUGS: ReadonlySet<string> = new Set(STANDARD_ROLE_ORDER)

const FREQUENCY_RANK = new Map<string, number>(
  STANDARD_ROLE_ORDER.map((slug, idx) => [slug, idx]),
)

export function isFullPoolPlayerCount(playerCount: PlayerCount): boolean {
  return playerCount >= 13
}

export function sortRolesByFrequency(roles: Role[]): Role[] {
  return roles.slice().sort((a, b) => {
    const rankA = FREQUENCY_RANK.get(a.slug) ?? Number.MAX_SAFE_INTEGER
    const rankB = FREQUENCY_RANK.get(b.slug) ?? Number.MAX_SAFE_INTEGER
    if (rankA !== rankB) return rankA - rankB
    if (b.avg_rating !== a.avg_rating) return b.avg_rating - a.avg_rating
    return a.name.localeCompare(b.name, 'zh-CN')
  })
}

export function getRolesForPool(roles: Role[], useFullPool: boolean): Role[] {
  const filtered = useFullPool ? roles : roles.filter((r) => STANDARD_ROLE_SLUGS.has(r.slug))
  return sortRolesByFrequency(filtered)
}
