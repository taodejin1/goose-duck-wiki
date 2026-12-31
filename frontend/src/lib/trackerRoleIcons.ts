import type { Faction } from '../types/role'

/**
 * 86 个鹅鸭杀角色的直观标识图标（与角色机制/称号一一对应）。
 * 若后台后续为角色上传了 avatar_url，UI 会优先展示图片头像，否则回退到此图标。
 */
export const ROLE_ICONS: Readonly<Record<string, string>> = {
  // ---- 鹅阵营 (35) ----
  'canadian-goose': '🍁',  // 加拿大鹅
  sheriff: '👮',           // 警长
  vigilante: '⚖️',         // 正义使者
  engineer: '🔧',          // 工程师
  gravy: '🍲',             // 肉汁
  birdwatcher: '🔭',       // 观鸟者
  celebrity: '🌟',         // 网红
  detective: '🔍',         // 侦探
  medium: '🔮',            // 通灵者
  mortician: '⚰️',         // 殡仪员
  mimic: '🪞',             // 模仿者
  bodyguard: '🛡️',         // 保镖
  avenger: '⚡',           // 复仇者
  astral: '👻',            // 星界行者
  tracker: '🐾',           // 追踪者
  scientist: '🧪',         // 科学家
  lobbyist: '🤝',          // 游说家
  politician: '🏛️',        // 政治家
  locksmith: '🔑',         // 锁匠
  adventurer: '🧭',        // 冒险家
  lover: '💕',             // 恋人
  inquisitor: '📜',        // 审判官
  'demon-hunter': '✝️',    // 恶魔猎手
  saint: '😇',             // 圣徒鹅
  seamstress: '🧵',        // 女裁缝
  goose: '🦢',             // 大白鹅
  'lucid-dreamer': '💭',   // 清醒梦者
  soldier: '🪖',           // 士兵
  survivalist: '🏕️',       // 生存专家
  coroner: '🩺',           // 验尸官
  'fortune-teller': '🎴',  // 算命师
  'street-urchin': '🧢',   // 街头顽童
  mechanic: '⚙️',          // 机械师
  technician: '💻',        // 技术员
  snoop: '👁️',             // 窥探者

  // ---- 鸭阵营 (39) ----
  assassin: '🎯',          // 刺客
  morphling: '🎭',         // 变形者
  professional: '💼',      // 专业杀手
  invisible: '🌫️',         // 隐形鸭
  cannibal: '🍖',          // 食鸟鸭
  silencer: '🤐',          // 静音者
  spy: '🕵️',               // 间谍
  'identity-thief': '🪪',  // 身份窃贼
  demolitionist: '💣',     // 爆炸王
  ninja: '🥷',             // 忍者
  undertaker: '🪦',        // 承办丧葬者
  hitman: '🔫',            // 雇佣杀手
  snitch: '📢',            // 告密者
  'party-duck': '🎉',      // 派对狂
  'serial-killer': '🩸',   // 连环杀手
  esper: '🌀',             // 超能力者
  warlock: '☠️',           // 术士
  preacher: '🕯️',          // 传教士
  sniper: '📍',            // 狙击手
  'high-priest': '📿',     // 大祭司
  initiate: '🌑',          // 新教徒
  'sin-eater': '😈',       // 食罪者
  'witch-doctor': '🪄',    // 巫医
  swordsman: '⚔️',         // 剑士
  carrier: '☣️',           // 携带者
  parasite: '🪱',          // 寄生虫
  'lost-duckling': '🐥',   // 迷路小鸭
  clown: '🤡',             // 小丑鸭
  cupid: '🏹',             // 丘比特
  mime: '🤌',              // 哑剧
  drone: '🚁',             // 无人机
  looter: '💰',            // 掠夺者
  spotter: '📡',           // 观察员
  wereduck: '🐺',          // 狼人鸭
  'dr-turducken': '🥼',    // 火鸡博士
  'turducken-monster': '👹', // 火鸡怪物
  vampire: '🧛',           // 吸血鬼
  mummy: '🤕',             // 木乃伊
  duck: '🦆',              // 普通鸭

  // ---- 中立阵营 (12) ----
  dodo: '🦤',              // 呆呆鸟
  pelican: '🍽️',           // 鹈鹕（吞人）
  vulture: '🦴',           // 秃鹫
  pigeon: '🕊️',            // 鸽子
  falcon: '🦅',            // 猎鹰
  'dueling-dodos': '🥊',   // 决斗呆呆鸟
  crow: '🐦',              // 乌鸦
  raven: '🪶',             // 渡鸦
  grandpa: '👴',           // 爷爷
  cuckoo: '🥚',            // 布谷鸟
  magpie: '💎',            // 喜鹊
  owl: '🦉',               // 猫头鹰
}

const FACTION_FALLBACK_ICON: Record<Faction, string> = {
  goose: '🦢',
  duck: '🦆',
  neutral: '🐦',
}

export function getRoleIcon(slug: string, faction: Faction): string {
  return ROLE_ICONS[slug] ?? FACTION_FALLBACK_ICON[faction]
}
