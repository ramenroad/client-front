import { BridgeMethods, has, invoke } from '@/shared/bridge'

/**
 * 네이티브 iOS 앱이 지도 시트 손잡이 끌기를 맡는 모드.
 *
 * WKWebView는 웹이 손가락을 따라 옮기는 것을 60Hz로만 그린다. 그래서 손잡이를 끄는 동안은 앱이 시트를
 * 그림으로 떠서 120Hz로 옮기고, 웹은 시트를 숨겨 뒀다가 앱이 놓은 높이로 다시 그린다.
 * 주고받는 것은 raising-app/docs/bridge.md의 "지도 시트 손잡이"에 있다.
 */
export const isNativeSheetDrag = () => has(BridgeMethods.sheetHandle)

type Rect = { x: number; y: number; width: number; height: number }

export type SheetHandleReport =
  | { handle: Rect; top: number; bottom: number; radius: number; detents: number[] }
  | { handle: null }

let lastReported = ''

/** 앱이 손짓을 가로챌 손잡이 자리와 시트가 멈출 높이(px)를 알린다. 끌 수 없는 동안은 handle을 null로 보낸다. */
export const reportSheetHandle = (report: SheetHandleReport) => {
  const serialized = JSON.stringify(report)
  if (serialized === lastReported) {
    return
  }
  lastReported = serialized
  invoke(BridgeMethods.sheetHandle, report).catch(() => {
    lastReported = ''
  })
}

export const afterPaint = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))

type SheetDragHandlers = {
  /**
   * 앱이 끌기를 시작한다. 그 자리가 정말 손잡이일 때만 true를 돌려준다.
   * expand면 앱이 펼친 모습을 그림으로 뜰 수 있게 시트를 상한 높이로 펼쳐 두고, 숨기는 것은 hide를 기다린다.
   * expand가 없는 옛 앱에는 바로 숨긴다.
   */
  begin: (x: number, y: number, expand: boolean) => Promise<boolean>
  /** 앱이 펼친 모습을 떴다. 시트를 숨긴다. */
  hide: () => Promise<boolean>
  /** 앱이 시트를 놓은 높이(px). 숨긴 채로 그 높이에 맞춰 다시 그린다. */
  end: (height: number) => Promise<boolean>
  /** 앱이 그림을 걷기 직전이다. 시트를 다시 보인다. */
  show: () => Promise<boolean>
}

/** 앱이 부를 __RAISING_BRIDGE__.sheetDrag를 건다. 돌려준 함수로 뗀다. */
export const bindNativeSheetDrag = (handlers: SheetDragHandlers) => {
  if (typeof window === 'undefined' || !isNativeSheetDrag()) {
    return () => {}
  }
  const sheetDrag = async (
    phase: 'begin' | 'hide' | 'end' | 'show',
    params: { x?: number; y?: number; expand?: boolean; height?: number } = {},
  ) => {
    switch (phase) {
      case 'begin':
        return handlers.begin(params.x ?? -1, params.y ?? -1, params.expand === true)
      case 'hide':
        return handlers.hide()
      case 'end':
        return typeof params.height === 'number' ? handlers.end(params.height) : false
      case 'show':
        return handlers.show()
      default:
        return false
    }
  }
  window.__RAISING_BRIDGE__ = { receive: () => {}, ...window.__RAISING_BRIDGE__, sheetDrag }
  return () => {
    if (window.__RAISING_BRIDGE__?.sheetDrag === sheetDrag) {
      window.__RAISING_BRIDGE__.sheetDrag = undefined
    }
    reportSheetHandle({ handle: null })
  }
}
