import { useEffect, useMemo, useRef, useState } from 'react'
import { BridgeMethods, BridgeTopics, invoke, on } from '@/shared/bridge'
import { getRadiusFromBounds, type MapBoundsSnapshot, type MapViewportSnapshot } from '@/shared/lib/naver-map'
import { useIsActiveScreen } from '@/shared/navigation'
import { LoadingLottie } from '@/shared/ui/lottie'
import render from '@/shared/ui/render'
import { NATIVE_MARKER_CAPTION, NATIVE_MARKER_SPRITES } from './model/markerIcon'
import { measureNativeMapLayout, openNativeMapHole, rasterizeSvg, type NativeMapLayout } from './model/nativeMapLayout'
import { DEFAULT_ZOOM, MIN_SHEET_PAN_PX, getViewportHeight, pixelsToLatitudeDelta } from './model/sheetPan'
import type { NaverMapProps } from './NaverMap'

type NativeViewport = { center: MapViewportSnapshot['center']; zoom: number; bounds: MapBoundsSnapshot }

type NativeMapEvent =
  | { event: 'ready'; viewport: NativeViewport }
  | { event: 'idle'; viewport: NativeViewport; byUser: boolean }
  | { event: 'markerTap'; id: string }
  | { event: 'tap' }
  | { event: 'error'; message?: string }

type ShowResult = { ready?: boolean; viewport?: NativeViewport } | undefined

// 앱이 이 시간 안에 지도를 띄웠다고 알리지 않으면 JavaScript 지도로 돌아간다.
const READY_TIMEOUT_MS = 5000
const MARKER_Z_INDEX = 100

const toSnapshot = (viewport: NativeViewport): MapViewportSnapshot => ({
  ...viewport,
  radius: getRadiusFromBounds(viewport.center, viewport.bounds),
})

const ignore = () => {}

interface NativeNaverMapProps<T> extends NaverMapProps<T> {
  /** 앱이 지도를 띄우지 못했을 때. 부른 쪽이 JavaScript 지도로 바꾼다. */
  onUnavailable: () => void
}

/**
 * 앱이 웹뷰 밑에 깐 네이티브 네이버 지도를 조종한다(raising-app/docs/bridge.md의 "네이티브 지도").
 *
 * 이 컴포넌트가 그리는 것은 투명한 칸뿐이다. 칸의 자리와 그 위에 얹힌 웹 요소의 자리를 앱에 알려서
 * 지도가 칸에 맞춰 보이고, 웹 요소가 없는 곳의 터치만 지도로 가게 한다. props는 NaverMap과 같다.
 */
export const NativeNaverMap = <T,>({
  initialCenter,
  initialZoom = DEFAULT_ZOOM,
  markers,
  selectedMarkerId,
  currentLocation,
  focusRequest,
  focusOffsetRatio = 0,
  onMapReady,
  onMapIdle,
  onFocusMove,
  onMarkerClick,
  onUnavailable,
}: NativeNaverMapProps<T>) => {
  const holeRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<MapViewportSnapshot | null>(null)
  const appliedOffsetRatioRef = useRef(focusOffsetRatio)
  const appliedFocusRequestRef = useRef(focusRequest)
  const [isReady, setIsReady] = useState(false)
  const [hasSprites, setHasSprites] = useState(false)
  const isActiveScreen = useIsActiveScreen()

  // 지도는 한 번만 띄우고 계속 쓰기 때문에, 바뀌는 값과 콜백은 ref로 읽어서 띄우는 effect를 다시 돌리지 않는다.
  const latest = useRef({ markers, isActiveScreen, onMapReady, onMapIdle, onMarkerClick, onUnavailable })
  useEffect(() => {
    latest.current = { markers, isActiveScreen, onMapReady, onMapIdle, onMarkerClick, onUnavailable }
  })

  const initialCamera = useRef({ lat: initialCenter.latitude, lng: initialCenter.longitude, zoom: initialZoom })

  useEffect(() => {
    const hole = holeRef.current
    if (!hole) {
      return
    }

    let isCancelled = false
    let hasShown = false
    let hasReported = false
    let lastSent = ''
    let lastLayout: NativeMapLayout | null = null
    let frameId = 0

    const closeHole = openNativeMapHole(hole)

    const ready = (viewport: NativeViewport) => {
      if (isCancelled || hasReported) {
        return
      }
      hasReported = true
      clearTimeout(readyTimer)
      viewportRef.current = toSnapshot(viewport)
      setIsReady(true)
      latest.current.onMapReady?.(viewportRef.current)
    }

    const unavailable = () => {
      if (!isCancelled) {
        latest.current.onUnavailable()
      }
    }

    const readyTimer = setTimeout(unavailable, READY_TIMEOUT_MS)

    const offEvent = on(BridgeTopics.mapEvent, (payload) => {
      const event = payload as NativeMapEvent
      switch (event.event) {
        case 'ready':
          ready(event.viewport)
          break
        case 'idle':
          viewportRef.current = toSnapshot(event.viewport)
          latest.current.onMapIdle?.(viewportRef.current)
          break
        case 'markerTap': {
          const marker = latest.current.markers.find((candidate) => candidate.id === event.id)
          if (marker) {
            // 화면 전체를 다시 그린 뒤 effect가 보내기를 기다리지 않고 마커 그림부터 바꾼다.
            invoke(BridgeMethods.mapSelect, { id: event.id }).catch(ignore)
            latest.current.onMarkerClick?.(marker.data)
          }
          break
        }
        case 'error':
          unavailable()
          break
        default:
          break
      }
    })

    // 시트를 끌거나 화면이 쌓이면 자리가 바뀐다. 매 프레임 재서 바뀌었을 때만 앱에 알린다.
    const sync = () => {
      frameId = requestAnimationFrame(sync)
      lastLayout = measureNativeMapLayout(hole) ?? lastLayout
      if (!lastLayout) {
        return
      }
      const params = { ...lastLayout, interactive: latest.current.isActiveScreen }
      const serialized = JSON.stringify(params)
      if (serialized === lastSent) {
        return
      }
      lastSent = serialized
      const isFirst = !hasShown
      hasShown = true
      invoke<ShowResult>(BridgeMethods.mapShow, isFirst ? { ...params, camera: initialCamera.current } : params).then(
        (result) => {
          if (result?.ready && result.viewport) {
            ready(result.viewport)
          }
        },
        isFirst ? unavailable : ignore,
      )
    }
    frameId = requestAnimationFrame(sync)

    Promise.all(
      NATIVE_MARKER_SPRITES.map(async ({ svg, ...sprite }) => ({
        ...sprite,
        uri: await rasterizeSvg(svg, sprite.width, sprite.height),
      })),
    )
      .then((sprites) => invoke(BridgeMethods.mapSprites, { sprites }))
      .then(() => {
        if (!isCancelled) {
          setHasSprites(true)
        }
      }, unavailable)

    return () => {
      isCancelled = true
      cancelAnimationFrame(frameId)
      clearTimeout(readyTimer)
      offEvent()
      closeHole()
      invoke(BridgeMethods.mapHide).catch(ignore)
    }
  }, [])

  const markerSnapshotKey = useMemo(
    () =>
      markers
        .map(
          (marker) =>
            `${marker.id}:${marker.position.latitude}:${marker.position.longitude}:${marker.title ?? ''}:${marker.inactive ? 'inactive' : 'active'}`,
        )
        .join('|'),
    [markers],
  )

  useEffect(() => {
    if (!isReady || !hasSprites) {
      return
    }
    invoke(BridgeMethods.mapMarkers, {
      markers: latest.current.markers.map((marker) => ({
        id: marker.id,
        lat: marker.position.latitude,
        lng: marker.position.longitude,
        icon: marker.inactive ? 'inactive' : 'normal',
        selectedIcon: marker.inactive ? 'inactive-selected' : 'selected',
        caption: marker.title,
        zIndex: MARKER_Z_INDEX,
      })),
      caption: NATIVE_MARKER_CAPTION,
    }).catch(ignore)
  }, [markerSnapshotKey, isReady, hasSprites])

  useEffect(() => {
    if (isReady) {
      invoke(BridgeMethods.mapSelect, { id: selectedMarkerId ?? null }).catch(ignore)
    }
  }, [selectedMarkerId, isReady])

  useEffect(() => {
    if (!isReady) {
      return
    }
    const location = currentLocation ? { lat: currentLocation.latitude, lng: currentLocation.longitude } : {}
    invoke(BridgeMethods.mapLocation, location).catch(ignore)
  }, [currentLocation, isReady])

  // NaverMap의 같은 effect와 같은 규칙이다: 매장을 고르면 시트에 가려지지 않은 영역의 중심에 오게 옮기고,
  // 시트 높이만 바뀌면 보던 지점이 그 중심에 남게 옮긴다.
  useEffect(() => {
    const viewport = viewportRef.current
    if (!isReady || !viewport) {
      return
    }

    const isNewFocusRequest = focusRequest !== appliedFocusRequestRef.current
    appliedFocusRequestRef.current = focusRequest

    if (isNewFocusRequest && focusRequest) {
      onFocusMove?.()
      const { latitude, longitude } = focusRequest.position
      const offsetPx = getViewportHeight() * focusOffsetRatio
      const latitudeShift = offsetPx > 0 ? pixelsToLatitudeDelta(latitude, offsetPx, viewport.zoom) : 0
      invoke(BridgeMethods.mapCamera, { lat: latitude - latitudeShift, lng: longitude }).catch(ignore)
      appliedOffsetRatioRef.current = focusOffsetRatio
      return
    }

    const deltaPx = getViewportHeight() * (appliedOffsetRatioRef.current - focusOffsetRatio)
    if (Math.abs(deltaPx) < MIN_SHEET_PAN_PX) {
      return
    }

    onFocusMove?.()
    const { latitude, longitude } = viewport.center
    const latitudeShift = pixelsToLatitudeDelta(latitude, deltaPx, viewport.zoom)
    invoke(BridgeMethods.mapCamera, { lat: latitude + latitudeShift, lng: longitude }).catch(ignore)
    appliedOffsetRatioRef.current = focusOffsetRatio
  }, [focusRequest, focusOffsetRatio, onFocusMove, isReady])

  return (
    <MapWrapper>
      <MapHole ref={holeRef} />
      {!isReady && (
        <MapStatusLayer>
          <LoadingLottie className="h-80 w-80" />
          <StatusText>지도를 불러오는 중</StatusText>
        </MapStatusLayer>
      )}
    </MapWrapper>
  )
}

const MapWrapper = render.article('relative h-full w-full overflow-hidden')

const MapHole = render.div('h-full w-full')

const MapStatusLayer = render.div(
  'absolute inset-0 z-10 flex flex-col items-center justify-center gap-8 bg-white text-center',
)

const StatusText = render.span('m-0 font-14-r text-gray-500')
