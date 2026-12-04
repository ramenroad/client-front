import type { ComponentType } from 'react'

export interface LoadingAnimationProps {
  loop: boolean
  autoplay: boolean
}

let loadedAnimation: ComponentType<LoadingAnimationProps> | null = null
let animationRequest: Promise<void> | null = null

export const getLoadedLoadingAnimation = () => loadedAnimation

/**
 * 로티 재생기와 애니메이션 데이터를 받아 둔다. 둘을 합치면 400KB쯤이라 첫 화면을 그리는 번들에는 넣지 않는다.
 * 실패하면 다음 호출에서 다시 받는다.
 */
export const preloadLoadingAnimation = () => {
  animationRequest ??= import('./LoadingAnimation').then(
    (module) => {
      loadedAnimation = module.LoadingAnimation
    },
    () => {
      animationRequest = null
    },
  )

  return animationRequest
}
