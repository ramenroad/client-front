import { useCallback, useEffect, useRef } from 'react'

// 스크롤 영역 위아래로 이만큼 안에 들어온 요소를 가깝다고 본다. 카드 네 장쯤 되는 거리다.
const NEAR_MARGIN_PX = 600

/**
 * 부모 스크롤 영역 가까이에 들어온 요소 안의 지연 로딩 이미지를 바로 받게 한다. 돌려주는 ref를 그 요소에 건다.
 *
 * WebKit은 중첩 스크롤 영역 안의 loading="lazy" 이미지를 그 영역 높이만큼만 미리 받는다.
 * 시트가 낮으면 카드 한 장 앞까지만 받아서, 목록을 넘길 때 썸네일이 한 박자 늦게 뜬다.
 * state로 두면 스크롤하는 동안 행이 하나씩 다시 그려져서 이미지 속성만 직접 바꾼다.
 */
export const useEagerImagesNearScrollArea = () => {
  const elementRef = useRef<HTMLElement | null>(null)

  const setElement = useCallback((node: unknown) => {
    elementRef.current = node instanceof HTMLElement ? node : null
  }, [])

  useEffect(() => {
    const element = elementRef.current

    if (!element) {
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) {
          return
        }

        element.querySelectorAll<HTMLImageElement>('img[loading="lazy"]').forEach((image) => {
          image.loading = 'eager'
        })
        observer.disconnect()
      },
      { root: element.parentElement, rootMargin: `${NEAR_MARGIN_PX}px 0px` },
    )

    observer.observe(element)

    return () => observer.disconnect()
  }, [])

  return setElement
}
