import { useState } from 'react'
import { BridgeMethods, has } from '@/shared/bridge'
import { NativeNaverMap } from './NativeNaverMap'
import { NaverMap, type NaverMapProps } from './NaverMap'

export { NaverMap } from './NaverMap'
export type { NaverMapFocusRequest, NaverMapMarker } from './NaverMap'

/**
 * 화면 전체를 쓰는 지도. 네이티브 지도를 가진 앱에서는 그것을 쓰고, 그 밖에는 JavaScript 지도를 쓴다.
 * 스크롤과 같이 움직여야 하는 작은 지도(매장 상세)는 NaverMap을 그대로 쓴다.
 */
export const FullScreenNaverMap = <T,>(props: NaverMapProps<T>) => {
  const [isNative, setIsNative] = useState(() => has(BridgeMethods.mapShow))

  if (isNative) {
    return <NativeNaverMap {...props} onUnavailable={() => setIsNative(false)} />
  }

  return <NaverMap {...props} />
}
