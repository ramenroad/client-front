import type { Id } from '@/shared/model'

export type UserSummary = {
  _id: Id
  nickname: string
  profileImageUrl: string
}

export type ReviewUserSummary = UserSummary & {
  avgReviewRating: number
  reviewCount: number
}

/** 레벨 진행 정보 (레벨 기능 이전 서버 응답에는 없음) */
export type MyLevelProgress = {
  level: number
  exp: number
  currentLevelExp: number
  nextLevelExp: number
}

export type MyInfo = UserSummary & {
  email: string
  levelProgress?: MyLevelProgress
}

export type UserInfo = {
  nickname: string
  profileImageUrl: string
  avgReviewRating: number
  reviewCount: number
  isPublic: boolean
  currentMonthReviewCount: number
  level?: number
}
