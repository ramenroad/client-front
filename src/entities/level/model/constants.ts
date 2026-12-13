import type { LevelTier } from './types'

/**
 * 레벨 배지 색 구간. 서버 `src/level/level.constants.ts`의 LEVEL_TIERS와 같은 값이다.
 * 목록 화면마다 정책 API를 기다리지 않도록 클라이언트에도 둔다.
 */
export const LEVEL_TIERS: LevelTier[] = [
  { minLevel: 1, color: '#5F6670', solidTextColor: '#FFFFFF' },
  { minLevel: 10, color: '#15803D', solidTextColor: '#FFFFFF' },
  { minLevel: 20, color: '#0F766E', solidTextColor: '#FFFFFF' },
  { minLevel: 30, color: '#1D4ED8', solidTextColor: '#FFFFFF' },
  { minLevel: 40, color: '#6D28D9', solidTextColor: '#FFFFFF' },
  { minLevel: 50, color: '#BE185D', solidTextColor: '#FFFFFF' },
  { minLevel: 60, color: '#B91C1C', solidTextColor: '#FFFFFF' },
  { minLevel: 70, color: '#E85500', solidTextColor: '#FFFFFF' },
  { minLevel: 80, color: '#A16207', solidTextColor: '#FFFFFF' },
  { minLevel: 90, color: '#1F2937', solidTextColor: '#F5C56B' },
  { minLevel: 100, color: '#111111', solidTextColor: '#FFFFFF', borderColor: '#FF5E00', icon: 'flame' },
  { minLevel: 200, color: '#111111', solidTextColor: '#FFD27A', borderColor: '#FFD27A', icon: 'crown' },
]

/** 레벨업 시트에서 쓰는 구간 색 이름 */
export const LEVEL_TIER_COLOR_NAMES: Record<number, string> = {
  1: '회색',
  10: '초록색',
  20: '청록색',
  30: '파란색',
  40: '보라색',
  50: '분홍색',
  60: '빨간색',
  70: '주황색',
  80: '금색',
  90: '검정',
  100: '불꽃',
  200: '왕관',
}

/** 리뷰 1개 평균 XP (다음 레벨까지 "리뷰 약 N개" 안내용) */
export const AVERAGE_REVIEW_EXP = 40
