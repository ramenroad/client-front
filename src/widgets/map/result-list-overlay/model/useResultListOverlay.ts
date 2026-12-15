import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { useIsActiveScreen } from '@/shared/navigation'
import { afterPaint, bindNativeSheetDrag, isNativeSheetDrag, reportSheetHandle } from './nativeSheetDrag'
import {
  clampSheetDvhTo,
  getSheetDetentsDvh,
  nearestSheetDetentDvh,
  parseSheetDvh,
  projectSheetDetentDvh,
  toSheetDvh,
} from './sheetHeight'
import { createSheetMotion, rubberBand, type SheetMotion } from './sheetMotion'
import { useSheetBounds } from './useSheetBounds'

interface UseResultListOverlayParams {
  currentHeight: string
  itemIds: string[]
  selectedId?: string | null
  onHeightChange: (height: string) => void
}

type DragState = {
  pointerId: number
  startY: number
  startPx: number
  // 플릭 속도를 재는 최근 표본과 누적 속도(px/ms, +면 위로 늘리는 방향)
  lastY: number
  lastTime: number
  velocity: number
}

// 리스트 최상단에서 시작한 제스처를 시트 드래그로 승격시키기 위한 후보 정보
type ContentDragCandidate = {
  pointerId: number
  startY: number
  startTime: number
  engaged: boolean
}

// 키보드 화살표 1회당 높이 변화량(dvh)
const KEYBOARD_STEP_DVH = 10
// 시트 높이 속도 평활(EMA) 계수(0~1). 클수록 순간적으로 튀는 속도에 둔감하다.
const SHEET_VELOCITY_SMOOTHING = 0.6
// 이 시간(ms)보다 오래 손이 멈춘 뒤 놓으면 플릭이 아니라 '정지 후 놓기'로 보고 속도를 0으로 처리한다.
const SHEET_VELOCITY_STILL_MS = 100
// 리스트 최상단에서 아래로 이만큼(px) 끌면 네이티브 스크롤 대신 시트 접기로 전환한다.
const SHEET_CONTENT_DRAG_THRESHOLD_PX = 8
// 시트의 rounded-t-16과 같은 값. 앱이 뜬 그림의 윗모서리를 같은 반지름으로 깎는다.
const SHEET_CORNER_RADIUS_PX = 16
// 앱이 끄는 동안 웹이 숨겨 둔 시트를 앱이 다시 보이라고 하지 않으면 스스로 보이는 시간(ms)
const NATIVE_DRAG_SHOW_FALLBACK_MS = 1200
// 시트 윗면과 그 위에 뜨는 지도 버튼 사이 거리(px)
const FLOATING_GAP_PX = 16

type SheetBounds = { minDvh: number; maxDvh: number; pxPerDvh: number }

// 손가락 위치를 보이는 높이(px)로 바꾼다. 하한 밑으로는 저항을 걸어 덜 따라오게 한다.
// 상한 위로는 늘려 둔 높이를 넘어 밑이 비어서 상한에서 멈춘다.
const heightAt = (drag: DragState, clientY: number, { minDvh, maxDvh, pxPerDvh }: SheetBounds) => {
  const minPx = minDvh * pxPerDvh
  const rawPx = drag.startPx + drag.startY - clientY
  if (rawPx < minPx) {
    return minPx - rubberBand(minPx - rawPx, minPx)
  }
  return Math.min(rawPx, maxDvh * pxPerDvh)
}

export const useResultListOverlay = ({
  currentHeight,
  itemIds,
  onHeightChange,
  selectedId,
}: UseResultListOverlayParams) => {
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map())
  const sheetRef = useRef<HTMLElement | null>(null)
  const handleRef = useRef<HTMLElement | null>(null)
  const floatingRef = useRef<HTMLElement | null>(null)
  const motionRef = useRef<SheetMotion | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const contentDragRef = useRef<ContentDragCandidate | null>(null)
  // 시트가 가고 있거나 멈춰 있는 높이(dvh). 이 값과 다른 높이가 props로 오면 그리로 미끄러진다.
  const aimDvhRef = useRef<number | null>(null)
  const isNativeDraggingRef = useRef(false)
  const nativeShowTimerRef = useRef(0)
  const [isMoving, setIsMoving] = useState(false)
  const [isGrabbed, setIsGrabbed] = useState(false)
  const isActiveScreen = useIsActiveScreen()
  const isNativeDrag = useMemo(() => isNativeSheetDrag(), [])

  // 시트 높이의 하한(손잡이+필터 헤더)·상한(검색바 아래)을 측정. 화면 크기에 따라 달라진다.
  const { minDvh, maxDvh, pxPerDvh } = useSheetBounds()
  const detents = useMemo(() => getSheetDetentsDvh(minDvh, maxDvh), [minDvh, maxDvh])
  const targetDvh = clampSheetDvhTo(parseSheetDvh(currentHeight), minDvh, maxDvh)
  // 움직임이 끝나 내려놓은 높이. 움직이는 동안에는 바뀌지 않는다.
  const [restingDvh, setRestingDvh] = useState(targetDvh)
  const itemIdsKey = useMemo(() => itemIds.join('|'), [itemIds])
  // 최소 높이(하한 근처)에선 필터 헤더까지만 보이고 리스트는 렌더링하지 않는다. 움직이는 동안은 드러날 수 있어서 그린다.
  const isListCollapsed = !isMoving && restingDvh <= minDvh + 1

  // 제스처 콜백이 렌더마다 바뀌지 않게, 드래그 도중 읽는 값은 ref로 둔다.
  const latest = useRef({ minDvh, maxDvh, pxPerDvh, detents, onHeightChange })
  useLayoutEffect(() => {
    latest.current = { minDvh, maxDvh, pxPerDvh, detents, onHeightChange }
  })

  const setSheetRef = useCallback((node: unknown) => {
    if (node instanceof HTMLElement) {
      sheetRef.current = node
      motionRef.current = createSheetMotion(node)
      motionRef.current.attach(floatingRef.current, FLOATING_GAP_PX)
      return
    }
    sheetRef.current = null
    motionRef.current = null
  }, [])

  const setFloatingRef = useCallback((node: unknown) => {
    floatingRef.current = node instanceof HTMLElement ? node : null
    motionRef.current?.attach(floatingRef.current, FLOATING_GAP_PX)
  }, [])

  const setHandleRef = useCallback((node: unknown) => {
    handleRef.current = node instanceof HTMLElement ? node : null
  }, [])

  const registerItemRef = useCallback((id: string) => {
    return (node: unknown) => {
      if (node instanceof HTMLElement) {
        itemRefs.current.set(id, node)
        return
      }

      itemRefs.current.delete(id)
    }
  }, [])

  const glideTo = useCallback((dvh: number, velocity = 0) => {
    const motion = motionRef.current
    if (!motion) {
      return
    }
    setIsMoving(true)
    motion.glide(
      dvh,
      dvh * latest.current.pxPerDvh,
      () => {
        setIsMoving(false)
        setRestingDvh(dvh)
      },
      velocity,
    )
  }, [])

  // 처음에는 움직임 없이 그 높이로 두고, 그 뒤로 props 높이가 바뀌면(매장 선택, 상세 열기 등) 미끄러뜨린다.
  useLayoutEffect(() => {
    const motion = motionRef.current
    if (!motion) {
      return
    }
    if (aimDvhRef.current === null) {
      aimDvhRef.current = targetDvh
      motion.rest(targetDvh)
      return
    }
    if (aimDvhRef.current === targetDvh) {
      return
    }
    aimDvhRef.current = targetDvh
    // 손으로 끄는 중이면 놓을 때 정한 높이가 이긴다.
    if (dragRef.current || isNativeDraggingRef.current) {
      return
    }
    glideTo(targetDvh)
  }, [targetDvh, glideTo])

  const beginDrag = useCallback((startY: number, pointerId: number, startTime: number) => {
    const motion = motionRef.current
    if (!motion) {
      return
    }
    const startPx = motion.grab(latest.current.maxDvh)
    dragRef.current = { pointerId, startY, startPx, lastY: startY, lastTime: startTime, velocity: 0 }
    setIsMoving(true)
    setIsGrabbed(true)
  }, [])

  const handlePointerMove = useCallback((event: PointerEvent<HTMLElement>) => {
    const drag = dragRef.current

    if (!drag || drag.pointerId !== event.pointerId) {
      return
    }

    // 최근 표본과의 차이로 순간 속도를 구해 EMA로 누적한다(위로 끌면 +).
    const elapsed = event.timeStamp - drag.lastTime

    if (elapsed > 0) {
      const instantaneous = (drag.lastY - event.clientY) / elapsed
      drag.velocity = drag.velocity * SHEET_VELOCITY_SMOOTHING + instantaneous * (1 - SHEET_VELOCITY_SMOOTHING)
      drag.lastY = event.clientY
      drag.lastTime = event.timeStamp
    }

    motionRef.current?.follow(heightAt(drag, event.clientY, latest.current))
  }, [])

  // 놓은 높이에 릴리스 속도를 반영해 가장 가까운 detent로 미끄러뜨린다.
  const finishDrag = useCallback(
    (heightPx: number, velocity: number) => {
      dragRef.current = null
      setIsGrabbed(false)
      const { detents: currentDetents, pxPerDvh, onHeightChange: changeHeight } = latest.current
      const snappedDvh = projectSheetDetentDvh(heightPx / pxPerDvh, velocity / pxPerDvh, currentDetents)
      aimDvhRef.current = snappedDvh
      glideTo(snappedDvh, velocity)
      changeHeight(toSheetDvh(snappedDvh))
    },
    [glideTo],
  )

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      // 앱이 손잡이를 맡는 동안은 앱이 손짓을 가로챈다. 시트가 미끄러지는 중에는 앱이 손잡이를 모르니 웹이 받는다.
      if (isNativeDrag && !motionRef.current?.isMoving()) {
        return
      }
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      beginDrag(event.clientY, event.pointerId, event.timeStamp)
    },
    [beginDrag, isNativeDrag],
  )

  const handlePointerUp = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const drag = dragRef.current

      if (!drag || drag.pointerId !== event.pointerId) {
        return
      }

      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }

      // 손이 멈춘 채로 놓았으면(표본이 오래됨) 플릭이 아니라 정지로 보고 속도를 버린다.
      const isStale = event.timeStamp - drag.lastTime > SHEET_VELOCITY_STILL_MS
      finishDrag(heightAt(drag, event.clientY, latest.current), isStale ? 0 : drag.velocity)
    },
    [finishDrag],
  )

  const handlePointerCancel = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const drag = dragRef.current

      if (!drag || drag.pointerId !== event.pointerId) {
        return
      }

      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }

      finishDrag(drag.startPx, 0)
    },
    [finishDrag],
  )

  // 리스트 콘텐츠 제스처: 기본은 네이티브 스크롤에 맡기고,
  // 최상단에서 아래로 끌 때만 시트 드래그(접기)로 승격시킨다.
  const handleContentPointerDown = useCallback((event: PointerEvent<HTMLElement>) => {
    contentDragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startTime: event.timeStamp,
      engaged: false,
    }
  }, [])

  const handleContentPointerMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const candidate = contentDragRef.current

      if (!candidate || candidate.pointerId !== event.pointerId) {
        return
      }

      if (candidate.engaged) {
        handlePointerMove(event)
        return
      }

      const movedDown = event.clientY - candidate.startY
      const isAtTop = event.currentTarget.scrollTop <= 0

      // 최상단 + 아래로 임계값 이상 끌었을 때만 시트 드래그로 승격(그 외엔 네이티브 스크롤 유지).
      if (isAtTop && movedDown > SHEET_CONTENT_DRAG_THRESHOLD_PX && !isNativeDraggingRef.current) {
        candidate.engaged = true
        event.currentTarget.setPointerCapture(event.pointerId)
        beginDrag(candidate.startY, event.pointerId, candidate.startTime)
        handlePointerMove(event)
      }
    },
    [beginDrag, handlePointerMove],
  )

  const handleContentPointerUp = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const candidate = contentDragRef.current

      if (!candidate || candidate.pointerId !== event.pointerId) {
        return
      }

      contentDragRef.current = null

      if (candidate.engaged) {
        handlePointerUp(event)
      }
    },
    [handlePointerUp],
  )

  const handleContentPointerCancel = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const candidate = contentDragRef.current

      if (!candidate || candidate.pointerId !== event.pointerId) {
        return
      }

      contentDragRef.current = null

      if (candidate.engaged) {
        handlePointerCancel(event)
      }
    },
    [handlePointerCancel],
  )

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        onHeightChange(toSheetDvh(clampSheetDvhTo(parseSheetDvh(currentHeight) + KEYBOARD_STEP_DVH, minDvh, maxDvh)))
      }

      if (event.key === 'ArrowDown') {
        event.preventDefault()
        onHeightChange(toSheetDvh(clampSheetDvhTo(parseSheetDvh(currentHeight) - KEYBOARD_STEP_DVH, minDvh, maxDvh)))
      }
    },
    [currentHeight, minDvh, maxDvh, onHeightChange],
  )

  // 앱이 손잡이를 끄는 동안의 약속. 시트를 숨겨 두고, 앱이 놓은 높이로 다시 그린 뒤 보인다.
  // 숨길 때 visibility를 쓰면 다시 보일 때 WebKit이 시트를 처음부터 다시 그려 한 순간 하얗게 비어서, 그린 것을 남겨 두는 opacity를 쓴다.
  useEffect(() => {
    const setHidden = (hidden: boolean) => {
      const sheet = sheetRef.current
      if (sheet) {
        sheet.style.opacity = hidden ? '0' : ''
        sheet.style.pointerEvents = hidden ? 'none' : ''
      }
    }

    const show = () => {
      window.clearTimeout(nativeShowTimerRef.current)
      isNativeDraggingRef.current = false
      setHidden(false)
    }

    const unbind = bindNativeSheetDrag({
      begin: async (x, y, expand) => {
        const sheet = sheetRef.current
        const handle = handleRef.current
        const motion = motionRef.current
        if (!sheet || !handle || !motion || dragRef.current || motion.isMoving() || isNativeDraggingRef.current) {
          return false
        }
        // 손잡이 위에 다른 것(모달 등)이 떠 있으면 앱이 가로채지 않게 한다. 시트 바로 위 여백은 앱이 손잡이로 친다.
        const hit = document.elementFromPoint(x, Math.max(y, handle.getBoundingClientRect().top))
        if (!hit || !handle.contains(hit)) {
          return false
        }
        isNativeDraggingRef.current = true
        if (expand) {
          // 위로 펼칠 때 드러날 리스트까지 앱의 그림에 담기게 상한 높이로 펼친다. 펼치는 순간은 앱이 그림으로 가린다.
          flushSync(() => setIsMoving(true))
          motion.rest(latest.current.maxDvh)
        } else {
          setHidden(true)
        }
        await afterPaint()
        return true
      },
      hide: async () => {
        if (!isNativeDraggingRef.current) {
          return false
        }
        setHidden(true)
        await afterPaint()
        return true
      },
      end: async (heightPx) => {
        const motion = motionRef.current
        if (!isNativeDraggingRef.current || !motion) {
          return false
        }
        const { detents: currentDetents, pxPerDvh, onHeightChange: changeHeight } = latest.current
        const snappedDvh = nearestSheetDetentDvh(heightPx / pxPerDvh, currentDetents)
        aimDvhRef.current = snappedDvh
        motion.rest(snappedDvh)
        flushSync(() => {
          setIsMoving(false)
          setRestingDvh(snappedDvh)
          changeHeight(toSheetDvh(snappedDvh))
        })
        window.clearTimeout(nativeShowTimerRef.current)
        nativeShowTimerRef.current = window.setTimeout(show, NATIVE_DRAG_SHOW_FALLBACK_MS)
        await afterPaint()
        return true
      },
      show: async () => {
        show()
        await afterPaint()
        return true
      },
    })

    return () => {
      unbind()
      show()
    }
  }, [])

  // 앱에 손잡이 자리와 멈출 높이를 알린다. 움직이는 중이거나 이 화면이 가려져 있으면 끌 수 없다고 알린다.
  useEffect(() => {
    if (!isNativeDrag) {
      return
    }
    const sheet = sheetRef.current
    const handle = handleRef.current
    if (!sheet || !handle || isMoving || !isActiveScreen) {
      reportSheetHandle({ handle: null })
      return
    }
    const frameId = requestAnimationFrame(() => {
      const handleRect = handle.getBoundingClientRect()
      const sheetRect = sheet.getBoundingClientRect()
      reportSheetHandle({
        handle: { x: handleRect.left, y: handleRect.top, width: handleRect.width, height: handleRect.height },
        top: sheetRect.top,
        bottom: sheetRect.bottom,
        radius: SHEET_CORNER_RADIUS_PX,
        detents: detents.map((dvh) => dvh * pxPerDvh),
      })
    })
    return () => cancelAnimationFrame(frameId)
  }, [isNativeDrag, isMoving, isActiveScreen, restingDvh, detents, pxPerDvh])

  useEffect(() => {
    if (!selectedId) {
      return
    }

    const selectedItem = itemRefs.current.get(selectedId)

    if (!selectedItem) {
      return
    }

    const scrollSelectedItem = () => {
      selectedItem.scrollIntoView({
        block: 'center',
        behavior: 'smooth',
      })
    }
    const frameId = window.requestAnimationFrame(scrollSelectedItem)
    const transitionFallbackId = window.setTimeout(scrollSelectedItem, 320)

    return () => {
      window.cancelAnimationFrame(frameId)
      window.clearTimeout(transitionFallbackId)
    }
  }, [itemIdsKey, selectedId])

  return {
    sheetRef: setSheetRef,
    floatingRef: setFloatingRef,
    isListCollapsed,
    isGrabbed,
    dragHandleProps: {
      ref: setHandleRef,
      role: 'slider',
      tabIndex: 0,
      'aria-label': '검색 결과 시트 높이 조절',
      'aria-orientation': 'vertical' as const,
      'aria-valuemin': Math.round(minDvh),
      'aria-valuemax': Math.round(maxDvh),
      'aria-valuenow': Math.round(restingDvh),
      onKeyDown: handleKeyDown,
      onPointerCancel: handlePointerCancel,
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
    },
    contentDragProps: {
      onPointerCancel: handleContentPointerCancel,
      onPointerDown: handleContentPointerDown,
      onPointerMove: handleContentPointerMove,
      onPointerUp: handleContentPointerUp,
    },
    registerItemRef,
  }
}
