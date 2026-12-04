import type { ComponentType } from 'react'
import Lottie from 'lottie-react'
import type { LottieComponentProps } from 'lottie-react'
import loadingAnimation from '@/assets/lotties/loading.json'
import type { LoadingAnimationProps } from './loader'

type LottieInteropModule =
  | ComponentType<LottieComponentProps>
  | {
      default: ComponentType<LottieComponentProps> | { default: ComponentType<LottieComponentProps> }
    }

const resolveLottieComponent = (module: LottieInteropModule) => {
  if (typeof module === 'function') {
    return module
  }

  if (typeof module.default === 'function') {
    return module.default
  }

  return module.default.default
}

const LottieComponent = resolveLottieComponent(Lottie as unknown as LottieInteropModule)

export const LoadingAnimation = ({ loop, autoplay }: LoadingAnimationProps) => {
  return <LottieComponent animationData={loadingAnimation} loop={loop} autoplay={autoplay} />
}
