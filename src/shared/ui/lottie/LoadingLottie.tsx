import { useEffect, useState } from 'react'
import render from '@/shared/ui/render'
import { getLoadedLoadingAnimation, preloadLoadingAnimation } from './loader'

const ANIMATION_LOAD_DELAY_MS = 1000

interface LoadingLottieProps {
  className?: string
  loop?: boolean
  autoplay?: boolean
}

export const LoadingLottie = ({ className, loop = true, autoplay = true }: LoadingLottieProps) => {
  // 보이는 도중에 스피너가 로티로 바뀌면 깜빡여 보인다. 마운트할 때 준비된 쪽으로 정해서 끝까지 쓴다.
  const [Animation] = useState(getLoadedLoadingAnimation)

  // 로더는 다른 청크나 응답을 기다리는 동안 뜬다. 그것과 대역폭을 다투지 않게, 오래 떠 있을 때만 여기서 받는다.
  useEffect(() => {
    const timer = window.setTimeout(() => void preloadLoadingAnimation(), ANIMATION_LOAD_DELAY_MS)

    return () => window.clearTimeout(timer)
  }, [])

  return (
    <Wrapper className={className} role="status" aria-label="불러오는 중">
      {Animation ? <Animation loop={loop} autoplay={autoplay} /> : <Spinner />}
    </Wrapper>
  )
}

const Wrapper = render.div('h-46 w-46')

const Spinner = render.span('block h-full w-full animate-spin rounded-full border-4 border-solid border-gray-100 border-t-orange')
