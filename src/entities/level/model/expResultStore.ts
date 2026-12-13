import type { ExpResult } from './types'

/**
 * 작성 직후 받은 XP 결과를 화면 이동과 상관없이 전역에서 보여주기 위한 이벤트 채널.
 * 리뷰 작성 후 바로 이전 화면으로 돌아가도 앱 루트의 레벨업 시트가 결과를 받는다.
 */
type Listener = (result: ExpResult) => void

const listeners = new Set<Listener>()

export const expResultStore = {
  publish(result: ExpResult | null) {
    if (!result) return
    listeners.forEach((listener) => listener(result))
  },
  subscribe(listener: Listener) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
}
