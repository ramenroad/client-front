import { AVERAGE_REVIEW_EXP, LEVEL_TIER_COLOR_NAMES, LEVEL_TIERS } from './constants'
import { expResultStore } from './expResultStore'
import type { ExpResult, LevelBadgeVariant, LevelProgress, LevelTier } from './types'

export const normalizeLevel = (level?: number | null) => {
  if (!level || !Number.isFinite(level) || level < 1) {
    return 1
  }
  return Math.floor(level)
}

export const getLevelTier = (level: number): LevelTier => {
  let tier = LEVEL_TIERS[0]
  for (const candidate of LEVEL_TIERS) {
    if (level >= candidate.minLevel) {
      tier = candidate
    }
  }
  return tier
}

export const getLevelBadgeVariant = (level: number): LevelBadgeVariant => {
  if (level >= 200) return 'legend'
  if (level >= 100) return 'master'
  if (level >= 90) return 'solid'
  return level % 10 >= 5 ? 'solid' : 'tint'
}

/** 레벨업으로 배지 색 구간이 바뀌었을 때 안내 문구 (안 바뀌었으면 null) */
export const getTierChangeMessage = (from: number, to: number) => {
  const prevTier = getLevelTier(from)
  const nextTier = getLevelTier(to)
  if (prevTier.minLevel === nextTier.minLevel) {
    return getLevelBadgeVariant(from) !== getLevelBadgeVariant(to) ? '배지가 더 진해졌어요' : null
  }
  if (nextTier.icon) {
    return `${LEVEL_TIER_COLOR_NAMES[nextTier.minLevel]} 배지를 얻었어요`
  }
  return `배지 색이 ${LEVEL_TIER_COLOR_NAMES[nextTier.minLevel]}으로 바뀌었어요`
}

export const getLevelProgressRatio = (progress: LevelProgress) => {
  const range = progress.nextLevelExp - progress.currentLevelExp
  if (range <= 0) return 0
  return Math.min(1, Math.max(0, (progress.exp - progress.currentLevelExp) / range))
}

export const getRemainingExp = (progress: LevelProgress) => Math.max(0, progress.nextLevelExp - progress.exp)

export const getRemainingReviewCount = (progress: LevelProgress) =>
  Math.max(1, Math.ceil(getRemainingExp(progress) / AVERAGE_REVIEW_EXP))

/** 작성 API 응답에서 XP 결과만 안전하게 꺼낸다 (구버전 서버는 빈 응답) */
export const pickExpResult = (response: unknown): ExpResult | null => {
  if (!response || typeof response !== 'object' || !('exp' in response)) {
    return null
  }
  const exp = (response as { exp: unknown }).exp
  if (!exp || typeof exp !== 'object' || typeof (exp as ExpResult).gained !== 'number') {
    return null
  }
  return exp as ExpResult
}

/** 작성 완료 토스트에 획득 XP를 덧붙인다. 0XP(상한·제한)면 원래 문구 그대로 */
export const withExpToastMessage = (message: string, result: ExpResult | null) => {
  if (!result || result.gained <= 0) {
    return message
  }
  return `${message} +${result.gained} XP`
}

/** 작성 API 응답에서 XP 결과를 꺼내 전역 레벨업 시트에 알린다 */
export const reportExpResult = (response: unknown) => {
  const result = pickExpResult(response)
  expResultStore.publish(result)
  return result
}
