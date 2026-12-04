const IDLE_FALLBACK_DELAY_MS = 100

/**
 * 브라우저가 한가해지면 task를 실행하고, 예약을 취소하는 함수를 돌려준다.
 * WebKit에는 requestIdleCallback이 없어서 짧은 지연으로 대신한다.
 */
export const runWhenIdle = (task: () => void, timeoutMs = 2000) => {
  if (typeof window.requestIdleCallback === 'function') {
    const handle = window.requestIdleCallback(task, { timeout: timeoutMs })

    return () => window.cancelIdleCallback(handle)
  }

  const handle = window.setTimeout(task, IDLE_FALLBACK_DELAY_MS)

  return () => window.clearTimeout(handle)
}
