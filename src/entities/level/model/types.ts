export type ExpAction = 'REVIEW_CREATE' | 'BOARD_CREATE' | 'COMMENT_CREATE' | 'BOARD_LIKE_RECEIVED'

export type ExpBlockedReason = 'DAILY_LIMIT' | 'RAMENYA_COOLDOWN'

export type LevelUp = {
  from: number
  to: number
}

/** 리뷰·게시글·댓글 작성 API가 돌려주는 XP 지급 결과 */
export type ExpResult = {
  gained: number
  blockedReason: ExpBlockedReason | null
  exp: number
  level: number
  levelUp: LevelUp | null
}

export type CreateWithExpResponse = {
  exp: ExpResult | null
}

export type LevelProgress = {
  level: number
  exp: number
  currentLevelExp: number
  nextLevelExp: number
}

export type LevelBadgeVariant = 'tint' | 'solid' | 'master' | 'legend'

export type LevelTier = {
  minLevel: number
  color: string
  solidTextColor: string
  borderColor?: string
  icon?: 'flame' | 'crown'
}

export type ExpRule = {
  action: ExpAction
  amount: number
  description: string
  dailyLimitCount: number
  bonuses: { amount: number; description: string }[]
  note: string | null
}

export type LevelPolicy = {
  curve: { base: number; exponent: number }
  tiers: LevelTier[]
  rules: ExpRule[]
  note: string
}
