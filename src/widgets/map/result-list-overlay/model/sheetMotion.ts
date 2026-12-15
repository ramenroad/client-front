import { SHEET_MAX_HEIGHT_CSS, SHEET_MIN_HEIGHT_CSS } from './sheetHeight'

const GLIDE_SHORTEST_MS = 180
const GLIDE_LONGEST_MS = 360
// 손을 뗀 속도를 이어받게 처음이 빠르고 끝이 느린 곡선을 쓴다.
const GLIDE_CURVE = { x1: 0.22, y1: 1, x2: 0.36, y2: 1 }
const GLIDE_EASING = `cubic-bezier(${GLIDE_CURVE.x1}, ${GLIDE_CURVE.y1}, ${GLIDE_CURVE.x2}, ${GLIDE_CURVE.y2})`
// transitionend가 오지 않는 경우(같은 자리로 가거나 화면이 가려짐)를 대비해 조금 뒤 스스로 끝낸다.
const GLIDE_FALLBACK_EXTRA_MS = 80

/**
 * 남은 거리를 가는 시간(ms). 곡선이 출발할 때의 기울기로 나눠서 손을 뗀 속도 그대로 이어진다.
 * speed는 목표 쪽으로 잰 손 속도(px/ms)이고, 0 이하면 거리만 보고 정한다.
 */
const glideDuration = (distancePx: number, speed: number) => {
  const longest = Math.min(GLIDE_LONGEST_MS, 220 + distancePx * 0.25)
  if (speed <= 0) {
    return longest
  }
  const matched = ((GLIDE_CURVE.y1 / GLIDE_CURVE.x1) * distancePx) / speed
  return Math.min(longest, Math.max(GLIDE_SHORTEST_MS, matched))
}

// 끝을 넘겨 끈 만큼에 걸 저항. iOS 스크롤처럼 넘길수록 덜 따라온다.
export const rubberBand = (overPx: number, dimensionPx: number) =>
  (overPx * dimensionPx * 0.55) / (dimensionPx + overPx * 0.55)

// 측정 지연이나 반올림이 있어도 필터 헤더는 보이고 검색바는 넘지 않게 CSS 하한과 상한으로 감싼다.
export const sheetHeightCss = (dvh: number) => `clamp(${SHEET_MIN_HEIGHT_CSS}, ${dvh}dvh, ${SHEET_MAX_HEIGHT_CSS})`

const readTranslateY = (element: HTMLElement) => {
  const { transform } = getComputedStyle(element)
  return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42
}

export type SheetMotion = ReturnType<typeof createSheetMotion>

/**
 * 시트 높이가 바뀌는 움직임을 transform으로만 그린다.
 *
 * height를 프레임마다 바꾸면 리스트 레이아웃을 매번 다시 계산해서 끊긴다. 그래서 움직이는 동안에는
 * 시트를 한 번만 크게 늘려 두고 아래로 내려서 보이는 높이를 맞춘다. 컴포지터만 쓰는 움직임이라
 * 손을 뗀 뒤의 미끄러짐은 iOS WKWebView에서도 120Hz로 돈다.
 */
export const createSheetMotion = (element: HTMLElement) => {
  // 움직이는 동안 늘려 둔 레이아웃 높이와 그중 화면에 보이는 높이(px)
  let laidPx = 0
  let shownPx = 0
  let frameId = 0
  let isMoving = false
  let endGlide: (() => void) | null = null
  // 시트 위에 떠서 같이 움직이는 칸(지도 버튼들). 시트와 같은 transform을 같은 전환으로 받아 어긋나지 않는다.
  let follower: HTMLElement | null = null
  let followerGapPx = 0

  // 시트 높이(CSS 값) 바로 위에 칸을 둔다. 멈춰 있을 때는 시트와 같은 CSS 식을 써서 화면 크기가 바뀌어도 따라간다.
  const placeFollower = (heightCss = element.style.height || '0px') => {
    if (follower) {
      follower.style.bottom = `calc(${heightCss} + ${followerGapPx}px)`
    }
  }

  const setTransform = (value: string) => {
    element.style.transform = value
    if (follower) {
      follower.style.transform = value
    }
  }

  const setTransition = (value: string) => {
    element.style.transition = value
    if (follower) {
      follower.style.transition = value
    }
  }

  const apply = () => {
    frameId = 0
    setTransform(`translate3d(0, ${laidPx - shownPx}px, 0)`)
  }

  const cancelGlide = () => {
    endGlide?.()
    endGlide = null
  }

  /** 움직이던 것을 지금 보이는 자리에 세우고 그 높이(px)를 돌려준다. */
  const stop = () => {
    cancelGlide()
    if (frameId) {
      cancelAnimationFrame(frameId)
      apply()
    }
    const translateY = readTranslateY(element)
    setTransition('none')
    setTransform(`translate3d(0, ${translateY}px, 0)`)
    laidPx = element.offsetHeight
    shownPx = laidPx - translateY
    isMoving = true
    return shownPx
  }

  /** 높이를 움직임 없이 바꾸고 transform을 걷는다. */
  const rest = (dvh: number) => {
    cancelGlide()
    cancelAnimationFrame(frameId)
    frameId = 0
    setTransition('none')
    element.style.height = sheetHeightCss(dvh)
    setTransform('')
    placeFollower()
    isMoving = false
  }

  /** 손가락으로 잡는다. 어디까지 끌어도 빈 곳이 보이지 않게 상한 높이로 늘려 둔다. 잡은 순간 보이는 높이(px)를 돌려준다. */
  const grab = (maxDvh: number) => {
    const startPx = stop()
    element.style.height = sheetHeightCss(maxDvh)
    laidPx = element.offsetHeight
    shownPx = startPx
    placeFollower(`${laidPx}px`)
    apply()
    return startPx
  }

  /** 보이는 높이를 px로 옮긴다. 같은 프레임 안의 여러 번은 한 번만 그린다. 늘려 둔 높이를 넘으면 밑이 비어서 거기서 멈춘다. */
  const follow = (px: number) => {
    shownPx = Math.max(0, Math.min(px, laidPx))
    if (!frameId) {
      frameId = requestAnimationFrame(apply)
    }
  }

  /** 보이는 높이를 targetPx까지 미끄러뜨린 뒤 targetDvh 높이로 내려놓는다. velocity는 위로 잰 손 속도(px/ms)다. */
  const glide = (targetDvh: number, targetPx: number, onDone: () => void, velocity = 0) => {
    stop()
    const fromPx = shownPx
    // 늘어나는 쪽이면 목표 높이로 먼저 레이아웃을 잡고, 보이는 높이는 그대로 둔 채 올린다.
    if (targetPx > laidPx) {
      element.style.height = sheetHeightCss(targetDvh)
      laidPx = element.offsetHeight
      shownPx = fromPx
      placeFollower(`${laidPx}px`)
      apply()
    }
    // 시작 자리를 스타일에 반영한 뒤 transition을 걸어야 거기서부터 움직인다.
    readTranslateY(element)
    const durationMs = glideDuration(Math.abs(targetPx - fromPx), targetPx >= fromPx ? velocity : -velocity)
    setTransition(`transform ${durationMs}ms ${GLIDE_EASING}`)
    shownPx = Math.min(targetPx, laidPx)
    apply()

    const handleEnd = (event: TransitionEvent) => {
      if (event.target === element && event.propertyName === 'transform') {
        finish()
      }
    }
    const timer = window.setTimeout(() => finish(), durationMs + GLIDE_FALLBACK_EXTRA_MS)
    const detach = () => {
      window.clearTimeout(timer)
      element.removeEventListener('transitionend', handleEnd)
    }
    const finish = () => {
      detach()
      endGlide = null
      rest(targetDvh)
      onDone()
    }
    element.addEventListener('transitionend', handleEnd)
    endGlide = detach
  }

  /** 시트 위에 띄울 칸을 붙인다. gapPx는 시트 윗면과 칸 아랫면 사이 거리다. */
  const attach = (node: HTMLElement | null, gapPx: number) => {
    follower = node
    followerGapPx = gapPx
    if (!node) {
      return
    }
    node.style.transition = element.style.transition
    node.style.transform = element.style.transform
    placeFollower()
  }

  return {
    attach,
    grab,
    follow,
    glide,
    rest,
    isMoving: () => isMoving,
  }
}
