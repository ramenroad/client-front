import { lazy, useState, type ComponentType } from 'react'

type ComponentModule<Props> = { default: ComponentType<Props> }

export type PreloadableComponent<Props> = ComponentType<Props> & {
  /** 청크를 미리 받는다. 실패해도 reject하지 않고, 다음 호출에서 다시 받는다. */
  preload: () => Promise<void>
}

/**
 * React.lazy처럼 쓰되 청크를 미리 받아 둘 수 있게 한다.
 *
 * lazy는 청크를 이미 받았어도 처음 그릴 때 한 번은 Suspense 폴백을 띄우고, 폴백은 한 번 뜨면 0.3초쯤 남는다.
 * 그래서 받아 둔 컴포넌트가 있으면 lazy를 거치지 않고 바로 그린다.
 */
export const lazyWithPreload = <Props extends object>(load: () => Promise<ComponentModule<Props>>) => {
  let Loaded: ComponentType<Props> | null = null
  let request: Promise<ComponentModule<Props>> | null = null

  const loadOnce = () => {
    request ??= load().then(
      (module) => {
        Loaded = module.default
        return module
      },
      (error: unknown) => {
        request = null
        throw error
      },
    )

    return request
  }

  const Lazy = lazy(loadOnce)

  const Preloadable: PreloadableComponent<Props> = (props) => {
    // 처음 그릴 때 고른 쪽을 끝까지 쓴다. 도중에 Lazy를 Loaded로 바꾸면 타입이 달라져서 화면이 리마운트된다.
    const [Component] = useState<ComponentType<Props>>(() => Loaded ?? Lazy)

    return <Component {...props} />
  }

  Preloadable.preload = () =>
    loadOnce().then(
      () => undefined,
      () => undefined,
    )

  return Preloadable
}
