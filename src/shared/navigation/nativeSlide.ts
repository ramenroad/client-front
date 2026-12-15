import { BridgeMethods, BridgeTopics, emit, has, invoke } from '@/shared/bridge'
import { navigationStore } from './navigationStore'

/**
 * 네이티브 iOS 앱이 화면을 옆으로 옮기는 모드.
 *
 * WKWebView는 웹이 옮기는 화면을 60Hz로만 그려서, 화면이 들어오고 나가는 움직임은 앱이 그리고
 * 웹은 움직이는 뷰 안이나 밑의 화면만 바꾼다. 주고받는 것은 raising-app/docs/bridge.md의
 * "화면이 들어오고 나가는 움직임"에 있다. 이 모드에서는 스택의 전환 시간이 0이다(app/stack/config.ts).
 */
export const isNativeSlide = () => has(BridgeMethods.navSlideIn)

type SlideResult = { moved?: boolean } | undefined

// 앱이 0.4초 안에 답을 못 받으면 그냥 밀어 넣는다. 그보다 조금 뒤에는 웹도 스스로 새 화면을 보인다.
const SELF_REVEAL_MS = 600
const BACK_WAIT_MS = 1000
// 앱은 back 답을 1.2초까지 기다린다. 스택 변경과 화면 정리를 합쳐 그 안에 끝낸다.
const SETTLE_WAIT_MS = 400

const screenSelector = (activityId: string) =>
  `[data-stackflow-component-name="AppScreen"][data-stackflow-activity-id="${CSS.escape(activityId)}"]`

let underStyle: HTMLStyleElement | null = null

/**
 * 위 화면을 가리고 그 밑 화면을 대신 보인다.
 * basic-ui는 밑 화면에 인라인 display:none과 transform을 걸어서 !important 규칙으로 덮는다.
 */
const showUnder = (underId: string, topId: string) => {
  if (!underStyle) {
    underStyle = document.createElement('style')
    document.head.appendChild(underStyle)
  }
  const under = screenSelector(underId)
  underStyle.textContent =
    `${under}{display:block!important}` +
    `${under}>[data-part="paper"]{transform:none!important;transition:none!important;opacity:1!important}` +
    `${screenSelector(topId)}{visibility:hidden!important}`
}

const clearUnder = () => {
  if (underStyle) {
    underStyle.textContent = ''
  }
}

const afterPaint = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))

let slideBackAllowed = false

/** 지금 화면에서 앱이 밀어 돌아가도 되는지. 스택이 바뀔 때마다 부른다. */
export const setSlideBackAllowed = (allowed: boolean) => {
  if (!isNativeSlide()) {
    return
  }
  slideBackAllowed = allowed
  emit(BridgeTopics.navState, { slideBack: allowed })
}

let revealPushed: (() => void) | null = null

/**
 * 새 화면을 쌓기 직전에 부른다. 앱이 앞 화면을 그림으로 뜰 때까지 앞 화면을 그대로 보여 주고,
 * 앱이 slideIn()을 부르면 새 화면으로 바꾼다.
 */
export const holdForSlideIn = (fromId: string, toId: string) => {
  revealPushed?.()
  showUnder(fromId, toId)
  const timer = setTimeout(() => revealPushed?.(), SELF_REVEAL_MS)
  const reveal = () => {
    clearTimeout(timer)
    revealPushed = null
    clearUnder()
  }
  revealPushed = reveal
  const revealIfMine = () => {
    if (revealPushed === reveal) {
      reveal()
    }
  }
  invoke<SlideResult>(BridgeMethods.navSlideIn).then((result) => {
    if (!result?.moved) {
      revealIfMine()
    }
  }, revealIfMine)
}

const slideIn = async () => {
  if (!revealPushed) {
    return false
  }
  revealPushed()
  await afterPaint()
  return true
}

let swipePair: { underId: string; topId: string } | null = null

/**
 * 스택이 바뀐 뒤에도 Stackflow는 useDeferredValue로 화면을 늦게 그린다. 위 화면이 빠지고
 * 밑 화면의 숨김(display:none)과 cupertino 이동값이 풀리기 전에 깔아 둔 스타일을 걷으면,
 * 몇 프레임 동안 떠난 화면이 다시 보이거나 앞 화면이 왼쪽으로 밀린 채 보인다.
 */
const isSettled = ({ underId, topId }: { underId: string; topId: string }) => {
  if (document.querySelector(screenSelector(topId))) {
    return false
  }
  const under = document.querySelector<HTMLElement>(screenSelector(underId))
  if (!under) {
    return true
  }
  const paper = under.querySelector<HTMLElement>(':scope > [data-part="paper"]')
  return under.style.display !== 'none' && !paper?.style.transform
}

const waitForSettled = (pair: { underId: string; topId: string }) =>
  new Promise<void>((resolve) => {
    const deadline = performance.now() + SETTLE_WAIT_MS
    const check = () => {
      if (isSettled(pair) || performance.now() > deadline) {
        resolve()
        return
      }
      requestAnimationFrame(check)
    }
    check()
  })

const waitForStackChange = () =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer)
      unsubscribe()
      resolve()
    }
    const timer = setTimeout(done, BACK_WAIT_MS)
    const unsubscribe = navigationStore.subscribe(done)
  })

const swipeBack = async (phase: 'begin' | 'back' | 'stay') => {
  if (phase === 'begin') {
    const { stack } = navigationStore.getSnapshot()
    if (!slideBackAllowed || stack.length < 2) {
      return false
    }
    revealPushed?.()
    swipePair = { underId: stack[stack.length - 2].id, topId: stack[stack.length - 1].id }
    showUnder(swipePair.underId, swipePair.topId)
    await afterPaint()
    return true
  }

  const pair = swipePair
  swipePair = null
  if (phase === 'back') {
    const changed = waitForStackChange()
    window.history.go(-1)
    await changed
    if (pair) {
      await waitForSettled(pair)
    }
  }

  clearUnder()
  await afterPaint()
  return true
}

let isSlidingBack = false

/** 뒤로 가기를 앱이 그리게 맡긴다. 맡길 수 없는 화면이면 false를 돌려주고, 부른 쪽이 직접 돌아간다. */
export const slideBackNatively = () => {
  if (!isNativeSlide() || !slideBackAllowed) {
    return false
  }
  // 빼는 중에 한 번 더 누른 것은 버린다. 받으면 앱이 맡지 못해 화면이 하나 더 빠진다.
  if (isSlidingBack) {
    return true
  }
  isSlidingBack = true
  const fallBack = () => window.history.go(-1)
  invoke<SlideResult>(BridgeMethods.navSlideBack)
    .then((result) => {
      if (!result?.moved) {
        fallBack()
      }
    }, fallBack)
    .finally(() => {
      isSlidingBack = false
    })
  return true
}

if (typeof window !== 'undefined' && isNativeSlide()) {
  window.__RAISING_BRIDGE__ = { receive: () => {}, ...window.__RAISING_BRIDGE__, swipeBack, slideIn }
}
