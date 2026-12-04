import { runWhenIdle } from '@/shared/lib/idle'
import { preloadLoadingAnimation } from '@/shared/ui/lottie'

const PRELOAD_START_DELAY_MS = 1500

type NetworkInformation = { saveData?: boolean; effectiveType?: string }

const isConstrainedNetwork = () => {
  const connection = (navigator as Navigator & { connection?: NetworkInformation }).connection

  return Boolean(connection?.saveData) || /2g$/.test(connection?.effectiveType ?? '')
}

/**
 * 첫 화면 로딩이 끝난 뒤 화면 청크를 하나씩 미리 받는다.
 * 받아 두면 화면을 넘길 때 청크를 기다리는 로더가 뜨지 않는다.
 */
export const scheduleChunkPreload = (preloads: Array<() => Promise<void>>) => {
  if (isConstrainedNetwork()) {
    return
  }

  const queue = [preloadLoadingAnimation, ...preloads]

  const runNext = () => {
    const preload = queue.shift()

    if (preload) {
      void preload().then(() => runWhenIdle(runNext))
    }
  }

  const start = () => window.setTimeout(() => runWhenIdle(runNext), PRELOAD_START_DELAY_MS)

  if (document.readyState === 'complete') {
    start()
  } else {
    window.addEventListener('load', start, { once: true })
  }
}
