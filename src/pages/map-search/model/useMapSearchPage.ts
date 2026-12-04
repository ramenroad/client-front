import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { goBack, navigationStore, useAppNavigate, useAppSearchParams } from '@/shared/navigation'
import { useNearbyRamenyasQuery, useRamenyaDetailQuery } from '@/entities/ramenya/api'
import {
  checkBusinessStatus,
  initialFilterOptions,
  OpenStatus,
  RAMENYA_LOCATION_LIST,
  SortType,
  type FilterOptions,
  type NearbyRamenya,
} from '@/entities/ramenya/model'
import { useRamenyaReviewsInfiniteQuery } from '@/entities/review/api'
import { useSearchResultsQuery } from '@/entities/search/api'
import type { SearchResult } from '@/entities/search/model'
import { useGoToLogin } from '@/entities/session/model'
import { useRamenyaBookmarks, type BookmarkedRamenya } from '@/features/bookmark'
import { getReviewCreatedTime } from '@/shared/lib/date'
import type { Coordinate, MapViewportSnapshot } from '@/shared/lib/naver-map'
import { calculateDistanceValue } from '@/shared/lib/number'
import { useToast } from '@/shared/ui/toast'
import { useCrossTabNavigate } from '@/shared/app-env'
import type { NaverMapFocusRequest, NaverMapMarker } from '@/widgets/map/naver-map'
import {
  MAP_RESULT_SHEET_HEIGHTS,
  MAP_RESULT_SHEET_MAX_DVH,
  MAP_RESULT_SHEET_MIN_DVH,
  parseSheetDvh,
} from '@/widgets/map/result-list-overlay'

type MapRamenya = NearbyRamenya | SearchResult

type SearchArea = {
  latitude: number
  longitude: number
  radius: number
}

type SyncSearchAreaOptions = {
  enableMapScopedSearch?: boolean
}

type CalendarAddTarget = {
  _id: string
  name: string
}

const DEFAULT_CENTER: Coordinate = {
  latitude: RAMENYA_LOCATION_LIST[0].location.latitude,
  longitude: RAMENYA_LOCATION_LIST[0].location.longitude,
}

const DEFAULT_ZOOM = 14
const DEFAULT_RADIUS = 3_000
const MAP_FILTER_STORAGE_KEY = 'mapPageFilterOptions'
const MAP_SHEET_HEIGHT_STORAGE_KEY = 'mapPageSheetHeight'
// 시트는 앱바 바로 위(bottom-0)에 붙으므로 추가 하단 오프셋 없음.
const MAP_SHEET_BOTTOM_OFFSET = 0
const MAP_FLOATING_BUTTON_GAP = 16
// 이 높이(dvh) 이상에서는 현재 위치 버튼을 숨긴다(시트가 화면 상단까지 올라온 상태).
const MAP_CURRENT_LOCATION_BUTTON_HIDE_DVH = 70
// 매장 포커스 시 하단시트에 가려지지 않도록 시트 높이의 절반만큼 화면 위로 올린다(보이는 지도 영역의 중앙 정렬).
const MAP_FOCUS_LIFT_SHEET_FRACTION = 0.5
const sortValues = Object.values(SortType)

const pad2 = (value: number) => String(value).padStart(2, '0')

const createDateKey = (date: Date) => {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

const createCalendarUrl = (visitDate: string) => {
  const searchParams = new URLSearchParams({
    month: visitDate.slice(0, 7),
    date: visitDate,
  })

  return `/my-calendar?${searchParams.toString()}`
}

const isFilterOptions = (value: unknown): value is FilterOptions => {
  if (!value || typeof value !== 'object') {
    return false
  }

  const filterOptions = value as Partial<FilterOptions>

  return (
    typeof filterOptions.isOpen === 'boolean' &&
    typeof filterOptions.sort === 'string' &&
    sortValues.includes(filterOptions.sort as SortType) &&
    Array.isArray(filterOptions.genre) &&
    filterOptions.genre.every((genre) => typeof genre === 'string')
  )
}

const getInitialFilterOptions = (): FilterOptions => {
  if (typeof window === 'undefined') {
    return initialFilterOptions
  }

  try {
    const storedFilterOptions = window.sessionStorage.getItem(MAP_FILTER_STORAGE_KEY)

    if (!storedFilterOptions) {
      return initialFilterOptions
    }

    const parsedFilterOptions: unknown = JSON.parse(storedFilterOptions)

    return isFilterOptions(parsedFilterOptions) ? parsedFilterOptions : initialFilterOptions
  } catch {
    return initialFilterOptions
  }
}

const saveFilterOptions = (filterOptions: FilterOptions) => {
  if (typeof window === 'undefined') {
    return
  }

  window.sessionStorage.setItem(MAP_FILTER_STORAGE_KEY, JSON.stringify(filterOptions))
}

const isStoredSheetHeight = (value: unknown): value is string => {
  if (typeof value !== 'string' || !value.endsWith('dvh')) {
    return false
  }

  const dvh = parseFloat(value)
  return Number.isFinite(dvh) && dvh >= MAP_RESULT_SHEET_MIN_DVH && dvh <= MAP_RESULT_SHEET_MAX_DVH
}

const getInitialSheetHeight = (): string => {
  if (typeof window === 'undefined') {
    return MAP_RESULT_SHEET_HEIGHTS.HALF
  }

  const storedSheetHeight = window.sessionStorage.getItem(MAP_SHEET_HEIGHT_STORAGE_KEY)

  return isStoredSheetHeight(storedSheetHeight) ? storedSheetHeight : MAP_RESULT_SHEET_HEIGHTS.HALF
}

const saveSheetHeight = (sheetHeight: string) => {
  if (typeof window === 'undefined') {
    return
  }

  window.sessionStorage.setItem(MAP_SHEET_HEIGHT_STORAGE_KEY, sheetHeight)
}

const parseNumberParam = (value: string | null) => {
  if (!value) {
    return undefined
  }

  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

const createSearchAreaFromViewport = (viewport: MapViewportSnapshot): SearchArea => ({
  latitude: viewport.center.latitude,
  longitude: viewport.center.longitude,
  radius: viewport.radius,
})

const getInitialArea = (searchParams: URLSearchParams): SearchArea | null => {
  const latitude = parseNumberParam(searchParams.get('latitude'))
  const longitude = parseNumberParam(searchParams.get('longitude'))
  const radius = parseNumberParam(searchParams.get('radius'))

  if (latitude === undefined || longitude === undefined || radius === undefined) {
    return null
  }

  return { latitude, longitude, radius }
}

// 위치 파라미터(lat/lng[/radius])를 비교용 키로 직렬화. '외부 네비게이션'과 '지도 자체 URL 동기화'를 구분하는 데 쓴다.
const areaKeyFromParams = (searchParams: URLSearchParams): string | null => {
  const latitude = parseNumberParam(searchParams.get('latitude'))
  const longitude = parseNumberParam(searchParams.get('longitude'))

  if (latitude === undefined || longitude === undefined) {
    return null
  }

  return `${latitude}:${longitude}:${parseNumberParam(searchParams.get('radius')) ?? ''}`
}

const getInitialCenter = (searchParams: URLSearchParams): Coordinate => {
  const latitude = parseNumberParam(searchParams.get('latitude'))
  const longitude = parseNumberParam(searchParams.get('longitude'))

  if (latitude === undefined || longitude === undefined) {
    return DEFAULT_CENTER
  }

  return { latitude, longitude }
}

const getRamenyaId = (ramenya: MapRamenya) => ramenya._id

// 저장한 매장(BookmarkedRamenya)을 지도 리스트/마커가 쓰는 MapRamenya 형태로 변환한다.
// 좌표는 서버가 내려줄 때만 있으므로, 없으면 NaN으로 두고 리스트에는 그대로 노출한다.
// (마커는 별도로 유효 좌표만 거른다.) 위치 정보가 없는 stub도 리스트에는 보여 '위치 무관' 요구를 만족시킨다.
const toSavedMapRamenya = (ramenya: BookmarkedRamenya): MapRamenya => ({
  _id: ramenya._id,
  name: ramenya.name,
  genre: ramenya.genre,
  address: ramenya.address ?? '',
  latitude: typeof ramenya.latitude === 'number' ? ramenya.latitude : NaN,
  longitude: typeof ramenya.longitude === 'number' ? ramenya.longitude : NaN,
  businessHours: ramenya.businessHours ?? [],
  thumbnailUrl: ramenya.thumbnailUrl ?? '',
  menus: [],
  rating: ramenya.rating,
  reviewCount: ramenya.reviewCount,
})

const hasValidCoords = (ramenya: { latitude: number; longitude: number }) =>
  Number.isFinite(ramenya.latitude) && Number.isFinite(ramenya.longitude)

const normalizeSearchText = (value: string) => value.trim().toLowerCase()

const isInactiveRamenya = (ramenya: MapRamenya) => {
  const { status } = checkBusinessStatus(ramenya.businessHours)

  return status !== OpenStatus.OPEN
}

const matchesOpenFilter = (ramenya: MapRamenya) => {
  return checkBusinessStatus(ramenya.businessHours).status === OpenStatus.OPEN
}

const matchesGenreFilter = (ramenya: MapRamenya, genres: string[]) => {
  return genres.every((selectedGenre) => ramenya.genre.includes(selectedGenre))
}

const sortByDistance = (ramenyas: MapRamenya[], currentLocation?: Coordinate | null) => {
  if (!currentLocation) {
    return ramenyas
  }

  return [...ramenyas].sort(
    (a, b) =>
      calculateDistanceValue(currentLocation, { latitude: a.latitude, longitude: a.longitude }) -
      calculateDistanceValue(currentLocation, { latitude: b.latitude, longitude: b.longitude }),
  )
}

// exemptId: 밖에서 콕 집어 지정된 매장(상세 → 지도 바로가기의 selectedId)은 필터에서 면제한다.
// 필터는 sessionStorage에 저장돼 다음 진입까지 살아있고, 특히 '영업 중'은 현재 시각으로 매번 판정되므로
// 면제하지 않으면 같은 딥링크가 시간대에 따라 리스트·마커·상세 시트에서 통째로 사라진다.
const filterMapRamenyas = (
  ramenyas: MapRamenya[],
  filterOptions: FilterOptions,
  currentLocation?: Coordinate | null,
  exemptId?: string | null,
) => {
  const isExempt = (ramenya: MapRamenya) => Boolean(exemptId) && getRamenyaId(ramenya) === exemptId

  let filteredRamenyas = ramenyas

  if (filterOptions.isOpen) {
    filteredRamenyas = filteredRamenyas.filter((ramenya) => isExempt(ramenya) || matchesOpenFilter(ramenya))
  }

  if (filterOptions.genre.length > 0) {
    filteredRamenyas = filteredRamenyas.filter(
      (ramenya) => isExempt(ramenya) || matchesGenreFilter(ramenya, filterOptions.genre),
    )
  }

  if (filterOptions.sort === SortType.DISTANCE) {
    return sortByDistance(filteredRamenyas, currentLocation)
  }

  if (filterOptions.sort === SortType.RATING) {
    return [...filteredRamenyas].sort((a, b) => (b.rating || 0) - (a.rating || 0))
  }

  return filteredRamenyas
}

const findAutoFocusRamenya = ({
  query,
  ramenyas,
}: {
  query: string
  ramenyas: MapRamenya[]
}) => {
  if (ramenyas.length === 0) {
    return null
  }

  const normalizedQuery = normalizeSearchText(query)
  const exactMatch = ramenyas.find((ramenya) => normalizeSearchText(ramenya.name) === normalizedQuery)

  return exactMatch ?? (ramenyas.length === 1 ? ramenyas[0] : null)
}

const updateMapSearchParams = (
  prev: URLSearchParams,
  updater: (nextParams: URLSearchParams) => void,
) => {
  const nextParams = new URLSearchParams(prev)
  updater(nextParams)
  return nextParams
}

const getCurrentPosition = () => {
  return new Promise<Coordinate>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        })
      },
      reject,
      {
        enableHighAccuracy: true,
        maximumAge: 60_000,
        timeout: 10_000,
      },
    )
  })
}

export const useMapSearchPage = () => {
  const navigate = useAppNavigate()
  const goToLogin = useGoToLogin()
  const crossTabNavigate = useCrossTabNavigate()
  const [searchParams, setSearchParams] = useAppSearchParams()
  const initialCenter = useMemo(() => getInitialCenter(searchParams), [searchParams])
  const initialZoom = useMemo(() => parseNumberParam(searchParams.get('level')) ?? DEFAULT_ZOOM, [searchParams])
  const initialKeyword = searchParams.get('keyword') ?? ''
  const [keyword, setKeyword] = useState(initialKeyword)
  const [searchKeyword, setSearchKeyword] = useState(initialKeyword)
  const [searchArea, setSearchArea] = useState<SearchArea | null>(() => getInitialArea(searchParams))
  // 지도가 멈출 때마다 바뀌지만 콜백에서만 읽는다. state로 두면 팬할 때마다 화면 전체가 다시 그려진다.
  const viewportRef = useRef<MapViewportSnapshot | null>(null)
  const [needsRefresh, setNeedsRefresh] = useState(false)
  const [currentLocation, setCurrentLocation] = useState<Coordinate | null>(null)
  const [focusRequest, setFocusRequest] = useState<NaverMapFocusRequest | null>(null)
  const [resultSheetHeight, setResultSheetHeight] = useState<string>(getInitialSheetHeight)
  const [filterOptions, setFilterOptions] = useState<FilterOptions>(getInitialFilterOptions)
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false)
  const [isSavedMode, setIsSavedMode] = useState(false)
  const [calendarAddTarget, setCalendarAddTarget] = useState<CalendarAddTarget | null>(null)
  const isFirstIdleRef = useRef(true)
  const suppressNextIdleRef = useRef(false)
  // handleMapIdle(빈 deps 콜백)에서 최신 저장모드 값을 읽기 위한 ref
  const isSavedModeRef = useRef(false)
  // #3: 지도가 URL에 마지막으로 쓴 위치 키. 외부 네비게이션(홈 지역 뱃지 등)과 지도 자체 동기화를 구분해
  // warm 지도 재중심 시 루프/지터를 막는다. 초기값=초기 파라미터 키(콜드 마운트 중복 재중심 방지).
  const lastSyncedAreaKeyRef = useRef<string | null>(areaKeyFromParams(searchParams))
  // 지도가 URL에 마지막으로 쓴 검색어. 위치 키와 같은 역할 — 홈 검색처럼 밖에서 들어온 검색어와
  // 지도 자체 검색을 구분한다. 초기값=초기 파라미터(콜드 마운트에서 중복 동기화 방지).
  const lastSyncedKeywordRef = useRef(initialKeyword)
  const { openToast } = useToast()
  const { isSignIn, bookmarkedIds, bookmarkedRamenyas, toggleBookmark } = useRamenyaBookmarks()
  const todayVisitDate = useMemo(() => createDateKey(new Date()), [])

  useEffect(() => {
    isSavedModeRef.current = isSavedMode
  }, [isSavedMode])

  useEffect(() => {
    let isCancelled = false

    if (!navigator.geolocation) {
      return
    }

    getCurrentPosition()
      .then((nextLocation) => {
        if (!isCancelled) {
          setCurrentLocation(nextLocation)
        }
      })
      .catch(() => undefined)

    return () => {
      isCancelled = true
    }
  }, [])

  useEffect(() => {
    saveFilterOptions(filterOptions)
  }, [filterOptions])

  useEffect(() => {
    saveSheetHeight(resultSheetHeight)
  }, [resultSheetHeight])

  const selectedId = searchParams.get('selectedId')
  const detailSheetId = searchParams.get('sheet') === 'detail' ? selectedId : null
  const trimmedKeyword = searchKeyword.trim()
  const isMapScopedSearch = searchParams.get('nearBy') === 'true'

  const nearbyParams = useMemo(() => {
    if (isSavedMode || trimmedKeyword || !searchArea) {
      return null
    }

    return searchArea
  }, [isSavedMode, searchArea, trimmedKeyword])

  const searchResultParams = useMemo(() => {
    if (!trimmedKeyword) {
      return null
    }

    if (!isMapScopedSearch) {
      return {
        query: trimmedKeyword,
      }
    }

    if (!searchArea) {
      return null
    }

    return {
      query: trimmedKeyword,
      latitude: searchArea.latitude,
      longitude: searchArea.longitude,
      radius: searchArea.radius,
      inLocation: true,
    }
  }, [isMapScopedSearch, searchArea, trimmedKeyword])

  const nearbyQuery = useNearbyRamenyasQuery(nearbyParams, {
    staleTime: 30_000,
  })
  const searchQuery = useSearchResultsQuery(searchResultParams, {
    staleTime: 30_000,
  })
  const detailQuery = useRamenyaDetailQuery(detailSheetId ?? '', {
    enabled: Boolean(detailSheetId),
    staleTime: 30_000,
  })
  const detailReviewsQuery = useRamenyaReviewsInfiniteQuery(
    { ramenyaId: detailSheetId ?? '', limit: 3 },
    {
      enabled: Boolean(detailSheetId),
      staleTime: 30_000,
    },
  )
  const shouldSearchGloballyAsFallback = Boolean(
    trimmedKeyword && isMapScopedSearch && searchQuery.isSuccess && (searchQuery.data?.length ?? 0) === 0,
  )
  const globalFallbackSearchQuery = useSearchResultsQuery(
    shouldSearchGloballyAsFallback
      ? {
          query: trimmedKeyword,
        }
      : null,
    {
      staleTime: 30_000,
    },
  )
  const isUsingGlobalSearchFallback = shouldSearchGloballyAsFallback
  const isGlobalSearchResult = Boolean(trimmedKeyword && (!isMapScopedSearch || isUsingGlobalSearchFallback))

  // 저장 모드: 위치/검색과 무관하게 내가 저장한 모든 매장을 보여준다(좌표 유무와 관계없이 리스트에 노출).
  const savedRamenyaList = useMemo<MapRamenya[]>(
    () => bookmarkedRamenyas.map(toSavedMapRamenya),
    [bookmarkedRamenyas],
  )

  const rawRamenyaList = useMemo<MapRamenya[]>(() => {
    if (isSavedMode) {
      return savedRamenyaList
    }

    if (trimmedKeyword) {
      return isUsingGlobalSearchFallback ? (globalFallbackSearchQuery.data ?? []) : (searchQuery.data ?? [])
    }

    return nearbyQuery.data?.ramenyas ?? []
  }, [
    isSavedMode,
    savedRamenyaList,
    globalFallbackSearchQuery.data,
    isUsingGlobalSearchFallback,
    nearbyQuery.data?.ramenyas,
    searchQuery.data,
    trimmedKeyword,
  ])
  const filteredRamenyaList = useMemo(
    () => filterMapRamenyas(rawRamenyaList, filterOptions, currentLocation),
    [currentLocation, filterOptions, rawRamenyaList],
  )
  // 면제 대상은 URL의 selectedId만 쓴다. effectiveSelectedId는 이 리스트에서 유도되므로(autoFocus) 순환한다.
  // 고른 매장이 이미 목록에 있으면 같은 배열을 돌려준다. 고를 때마다 새 배열을 만들면 마커 전체가 지워졌다가 다시 만들어진다.
  const ramenyaList = useMemo(() => {
    if (!selectedId || filteredRamenyaList.some((ramenya) => getRamenyaId(ramenya) === selectedId)) {
      return filteredRamenyaList
    }

    return filterMapRamenyas(rawRamenyaList, filterOptions, currentLocation, selectedId)
  }, [currentLocation, filterOptions, filteredRamenyaList, rawRamenyaList, selectedId])

  const autoFocusRamenya = useMemo(() => {
    if (!isGlobalSearchResult || selectedId) {
      return null
    }

    return findAutoFocusRamenya({
      query: trimmedKeyword,
      ramenyas: ramenyaList,
    })
  }, [isGlobalSearchResult, ramenyaList, selectedId, trimmedKeyword])

  const effectiveSelectedId = selectedId ?? (autoFocusRamenya ? getRamenyaId(autoFocusRamenya) : null)
  const autoFocusRequest = useMemo<NaverMapFocusRequest | null>(() => {
    if (!autoFocusRamenya) {
      return null
    }

    return {
      id: `search-${getRamenyaId(autoFocusRamenya)}-${searchQuery.dataUpdatedAt}-${globalFallbackSearchQuery.dataUpdatedAt}`,
      position: {
        latitude: autoFocusRamenya.latitude,
        longitude: autoFocusRamenya.longitude,
      },
    }
  }, [autoFocusRamenya, globalFallbackSearchQuery.dataUpdatedAt, searchQuery.dataUpdatedAt])
  const mapFocusRequest = focusRequest ?? autoFocusRequest

  const selectedRamenya = useMemo(
    () => ramenyaList.find((ramenya) => getRamenyaId(ramenya) === effectiveSelectedId) ?? null,
    [effectiveSelectedId, ramenyaList],
  )

  const markerData = useMemo<NaverMapMarker<MapRamenya>[]>(
    () =>
      // 좌표가 없는(저장 모드의 좌표 미제공) 매장은 지도에 찍을 수 없어 마커에서 제외한다.
      ramenyaList.filter(hasValidCoords).map((ramenya) => ({
        id: getRamenyaId(ramenya),
        position: {
          latitude: ramenya.latitude,
          longitude: ramenya.longitude,
        },
        title: ramenya.name,
        inactive: isInactiveRamenya(ramenya),
        data: ramenya,
      })),
    [ramenyaList],
  )

  const resultItems = useMemo(
    () =>
      ramenyaList.map((ramenya) => ({
        id: getRamenyaId(ramenya),
        name: ramenya.name,
        address: ramenya.address,
        // 좌표가 없으면 거리 계산을 건너뛰도록 undefined로 넘긴다.
        latitude: Number.isFinite(ramenya.latitude) ? ramenya.latitude : undefined,
        longitude: Number.isFinite(ramenya.longitude) ? ramenya.longitude : undefined,
        genre: ramenya.genre,
        thumbnailUrl: ramenya.thumbnailUrl || '',
        rating: ramenya.rating,
        reviewCount: ramenya.reviewCount,
        businessHours: ramenya.businessHours,
        ramenya,
      })),
    [ramenyaList],
  )
  const detailReviews = useMemo(
    () =>
      (detailReviewsQuery.data?.pages.flatMap((page) => page.reviews) ?? [])
        .sort((a, b) => getReviewCreatedTime(b.createdAt) - getReviewCreatedTime(a.createdAt))
        .slice(0, 3),
    [detailReviewsQuery.data],
  )

  const isLoading = trimmedKeyword
    ? searchQuery.isFetching || (shouldSearchGloballyAsFallback && globalFallbackSearchQuery.isFetching)
    : nearbyQuery.isFetching
  const isDetailSheetOpen = Boolean(detailSheetId)
  const shouldShowCurrentLocationButton = parseSheetDvh(resultSheetHeight) < MAP_CURRENT_LOCATION_BUTTON_HIDE_DVH
  const currentLocationButtonBottom = `calc(${resultSheetHeight} + ${
    MAP_SHEET_BOTTOM_OFFSET + MAP_FLOATING_BUTTON_GAP
  }px)`
  // 포커스 좌표를 화면 중앙에서 위로 올릴 비율(뷰포트 높이 대비). NaverMap이 px로 환산해 적용한다.
  const focusOffsetRatio = (parseSheetDvh(resultSheetHeight) / 100) * MAP_FOCUS_LIFT_SHEET_FRACTION

  // 검색바 좌측 뒤로가기(지도 보기 상태). 되돌릴 웹 히스토리가 있으면 pop, 없으면(지도 탭 루트) 홈 탭으로.
  const handleSearchBack = useCallback(() => {
    if (navigationStore.getSnapshot().canGoBack) {
      goBack()
      return
    }
    crossTabNavigate('/')
  }, [crossTabNavigate])

  const setSelectedRamenya = useCallback(
    (ramenya: MapRamenya) => {
      const ramenyaId = getRamenyaId(ramenya)
      suppressNextIdleRef.current = true
      // 필터 헤더만 보이는 최소 상태(HALF 미만)면 리스트가 보이도록 반쯤 올린다.
      setResultSheetHeight((prev) =>
        parseSheetDvh(prev) < parseSheetDvh(MAP_RESULT_SHEET_HEIGHTS.HALF) ? MAP_RESULT_SHEET_HEIGHTS.HALF : prev,
      )
      // 좌표가 있는 매장만 지도 포커스를 이동한다(저장 모드의 좌표 미제공 매장 보호).
      if (hasValidCoords(ramenya)) {
        setFocusRequest({
          id: `${ramenyaId}-${Date.now()}`,
          position: {
            latitude: ramenya.latitude,
            longitude: ramenya.longitude,
          },
        })
      }
      setSearchParams(
        (prev) =>
          updateMapSearchParams(prev, (nextParams) => {
            nextParams.set('selectedId', ramenyaId)
            nextParams.delete('sheet')
          }),
        { replace: true },
      )
    },
    [setSearchParams],
  )

  const openDetailSheet = useCallback(
    (ramenya: MapRamenya) => {
      const ramenyaId = getRamenyaId(ramenya)

      suppressNextIdleRef.current = true
      setResultSheetHeight(MAP_RESULT_SHEET_HEIGHTS.EXPANDED)
      if (hasValidCoords(ramenya)) {
        setFocusRequest({
          id: `detail-${ramenyaId}-${Date.now()}`,
          position: {
            latitude: ramenya.latitude,
            longitude: ramenya.longitude,
          },
        })
      }
      setSearchParams((prev) =>
        updateMapSearchParams(prev, (nextParams) => {
          nextParams.set('selectedId', ramenyaId)
          nextParams.set('sheet', 'detail')
        }),
      )
    },
    [setSearchParams],
  )

  const closeDetailSheet = useCallback(() => {
    setResultSheetHeight(MAP_RESULT_SHEET_HEIGHTS.HALF)
    setSearchParams(
      (prev) =>
        updateMapSearchParams(prev, (nextParams) => {
          nextParams.delete('sheet')
        }),
      { replace: true },
    )
  }, [setSearchParams])

  const syncSearchAreaToUrl = useCallback(
    (area: SearchArea, zoom?: number, options?: SyncSearchAreaOptions) => {
      // 이 URL 변경은 지도 자체 동기화임을 표시 → 아래 외부-네비게이션 재중심 effect가 무시(루프 방지).
      lastSyncedAreaKeyRef.current = `${area.latitude}:${area.longitude}:${area.radius}`
      setSearchParams(
        (prev) =>
          updateMapSearchParams(prev, (nextParams) => {
            nextParams.set('latitude', area.latitude.toString())
            nextParams.set('longitude', area.longitude.toString())
            nextParams.set('radius', area.radius.toString())

            if (zoom !== undefined) {
              nextParams.set('level', zoom.toString())
            }

            if (!trimmedKeyword || options?.enableMapScopedSearch) {
              nextParams.set('nearBy', 'true')
            }

            nextParams.delete('selectedId')
            nextParams.delete('sheet')
          }),
        { replace: true },
      )
    },
    [setSearchParams, trimmedKeyword],
  )

  // #3: warm 지도 외부 네비게이션 동기화 — 홈 지역 뱃지·홈 검색·상세의 '라이징 지도 바로가기'처럼 밖에서
  // URL이 바뀌면(우리가 쓴 게 아니면) 이미 떠 있는 지도를 그 URL에 맞춘다. 콜드 마운트·자체 동기화는 무시.
  //
  // 위치뿐 아니라 검색어까지 보는 이유: 지도는 singleton이라 재진입해도 리마운트되지 않는다(navigator가
  // replaceStep으로 파라미터만 갈아끼운다). useState 초기값으로 한 번 읽은 keyword가 그대로 남으므로,
  // URL만 갈리고 상태가 옛것이면 "홈에서 검색했는데 결과가 그대로" / "상세에서 지도로 왔는데 옛 검색
  // 결과만 뜨고 그 매장은 리스트에 없다"가 된다.
  useEffect(() => {
    const urlKeyword = searchParams.get('keyword') ?? ''
    const isExternalKeyword = urlKeyword !== lastSyncedKeywordRef.current
    const areaKey = areaKeyFromParams(searchParams)
    const isExternalArea = areaKey !== null && areaKey !== lastSyncedAreaKeyRef.current

    if (!isExternalKeyword && !isExternalArea) {
      return
    }

    const latitude = parseNumberParam(searchParams.get('latitude'))
    const longitude = parseNumberParam(searchParams.get('longitude'))
    const radius = parseNumberParam(searchParams.get('radius'))

    // URL(외부 시스템) 변화에 React 상태를 동기화하는 경우 — set-state-in-effect의 정당한 예외(규칙 메시지 명시).
    /* eslint-disable react-hooks/set-state-in-effect */
    if (isExternalKeyword) {
      lastSyncedKeywordRef.current = urlKeyword
      setKeyword(urlKeyword)
      setSearchKeyword(urlKeyword)
    }

    // 저장 모드는 URL에 없는 화면 상태라 재진입해도 살아남는다. 밖에서 검색어·위치를 지정해 들어왔는데
    // 저장 모드가 켜져 있으면 리스트가 북마크 목록으로 고정돼 정작 그 대상이 보이지 않는다 → 해제한다.
    setIsSavedMode(false)
    setNeedsRefresh(false)

    if (isExternalArea && latitude !== undefined && longitude !== undefined) {
      lastSyncedAreaKeyRef.current = areaKey
      setFocusRequest({ id: `nav-${areaKey}`, position: { latitude, longitude } })

      // 영역(반경)까지 온 '지역 이동'이면 검색영역을 갱신해 그 지역 주변 결과를 보여준다.
      if (radius !== undefined) {
        setSearchArea({ latitude, longitude, radius })
      }
    } else {
      // 검색어만 온 경우(홈 검색) — 검색 결과의 자동 포커스(autoFocusRequest)가 지도를 잡도록 비워둔다.
      setFocusRequest(null)
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [searchParams])

  const handleMapReady = useCallback((nextViewport: MapViewportSnapshot) => {
    viewportRef.current = nextViewport
    setSearchArea((prev) => prev ?? createSearchAreaFromViewport(nextViewport))
  }, [])

  const handleMapIdle = useCallback((nextViewport: MapViewportSnapshot) => {
    viewportRef.current = nextViewport

    if (isFirstIdleRef.current) {
      isFirstIdleRef.current = false
      return
    }

    if (suppressNextIdleRef.current) {
      suppressNextIdleRef.current = false
      return
    }

    // 저장 모드에선 위치 기반 '이 지역 재검색' 안내를 띄우지 않는다.
    if (isSavedModeRef.current) {
      return
    }

    setNeedsRefresh(true)
  }, [])

  const handleRefresh = useCallback(() => {
    const viewport = viewportRef.current

    if (!viewport) {
      return
    }

    const nextArea = createSearchAreaFromViewport(viewport)
    setIsSavedMode(false)
    setSearchArea(nextArea)
    setNeedsRefresh(false)
    setFocusRequest(null)
    syncSearchAreaToUrl(nextArea, viewport.zoom, {
      enableMapScopedSearch: true,
    })
  }, [syncSearchAreaToUrl])

  const handleKeywordSelect = useCallback(
    (nextKeyword: string, isNearBy?: boolean) => {
      const normalizedKeyword = nextKeyword.trim()
      const viewport = viewportRef.current

      // 이 검색어 변경은 지도 자체 동기화임을 표시 → 위 외부-네비게이션 effect가 무시(중복 동기화 방지).
      lastSyncedKeywordRef.current = normalizedKeyword
      setIsSavedMode(false)
      setKeyword(normalizedKeyword)
      setSearchKeyword(normalizedKeyword)
      setNeedsRefresh(false)
      setFocusRequest(null)

      if (viewport) {
        setSearchArea(createSearchAreaFromViewport(viewport))
      }

      setSearchParams(
        (prev) =>
          updateMapSearchParams(prev, (nextParams) => {
            if (normalizedKeyword) {
              nextParams.set('keyword', normalizedKeyword)
            } else {
              nextParams.delete('keyword')
            }

            if (isNearBy) {
              nextParams.set('nearBy', 'true')
            } else {
              nextParams.delete('nearBy')
            }

            nextParams.delete('selectedId')
            nextParams.delete('sheet')
          }),
        { replace: true },
      )
    },
    [setSearchParams],
  )

  const handleKeywordClear = useCallback(() => {
    const viewport = viewportRef.current
    const nextArea = viewport ? createSearchAreaFromViewport(viewport) : searchArea

    // 검색어와 위치를 모두 지도 자체 동기화로 표시한다. 위치 키를 빼먹으면 아래에서 쓴 URL을 외부 진입으로
    // 오인해 같은 자리로 한 번 더 팬한다(지도가 까닭 없이 들썩인다).
    lastSyncedKeywordRef.current = ''
    if (nextArea) {
      lastSyncedAreaKeyRef.current = `${nextArea.latitude}:${nextArea.longitude}:${nextArea.radius}`
    }

    setKeyword('')
    setSearchKeyword('')
    setNeedsRefresh(false)
    setFocusRequest(null)

    if (nextArea) {
      setSearchArea(nextArea)
    }

    setSearchParams(
      (prev) =>
        updateMapSearchParams(prev, (nextParams) => {
          nextParams.delete('keyword')
          nextParams.delete('selectedId')
          nextParams.delete('sheet')
          nextParams.set('nearBy', 'true')

          if (!nextArea) {
            return
          }

          nextParams.set('latitude', nextArea.latitude.toString())
          nextParams.set('longitude', nextArea.longitude.toString())
          nextParams.set('radius', nextArea.radius.toString())

          if (viewport?.zoom !== undefined) {
            nextParams.set('level', viewport.zoom.toString())
          }
        }),
      { replace: true },
    )
  }, [searchArea, setSearchParams])

  const handleCurrentLocationClick = useCallback(async () => {
    if (!navigator.geolocation) {
      openToast('이 브라우저에서는 위치 정보를 지원하지 않습니다.', undefined, 'error')
      return
    }

    try {
      const nextLocation = await getCurrentPosition()
      const viewport = viewportRef.current
      const nextArea = {
        latitude: nextLocation.latitude,
        longitude: nextLocation.longitude,
        radius: viewport?.radius ?? searchArea?.radius ?? DEFAULT_RADIUS,
      }

      suppressNextIdleRef.current = true
      setIsSavedMode(false)
      setCurrentLocation(nextLocation)
      setSearchArea(nextArea)
      setNeedsRefresh(false)
      setFocusRequest({
        id: `current-${Date.now()}`,
        position: nextLocation,
      })
      syncSearchAreaToUrl(nextArea, viewport?.zoom ?? initialZoom)
    } catch {
      openToast('현재 위치를 확인하지 못했습니다. 위치 권한을 확인해주세요.', undefined, 'error')
    }
  }, [initialZoom, openToast, searchArea, syncSearchAreaToUrl])

  const handleMapFocusMove = useCallback(() => {
    suppressNextIdleRef.current = true
  }, [])

  const handleBookmarkToggle = useCallback(
    (ramenyaId: string) => {
      if (!isSignIn) {
        setIsLoginModalOpen(true)
        return
      }

      toggleBookmark(ramenyaId)
    },
    [isSignIn, toggleBookmark],
  )

  const handleCalendarAddOpen = useCallback(
    (ramenya: CalendarAddTarget) => {
      if (!isSignIn) {
        setIsLoginModalOpen(true)
        return
      }

      setCalendarAddTarget(ramenya)
    },
    [isSignIn],
  )

  const handleCalendarAddClose = useCallback(() => {
    setCalendarAddTarget(null)
  }, [])

  const handleNavigateCalendarPage = useCallback(
    (visitDate: string) => {
      navigate(createCalendarUrl(visitDate))
    },
    [navigate],
  )

  const handleToggleSavedMode = useCallback(() => {
    if (!isSignIn) {
      setIsLoginModalOpen(true)
      return
    }

    const nextSavedMode = !isSavedModeRef.current
    setIsSavedMode(nextSavedMode)
    setNeedsRefresh(false)
    setFocusRequest(null)

    if (nextSavedMode) {
      // 저장 모드 진입: 위치/검색 상태를 정리하고 시트를 반쯤 올려 리스트를 보여준다.
      // 검색어를 URL에서 지우는 것도 지도 자체 변경이다 — 표시하지 않으면 외부-네비게이션 effect가
      // 이를 외부 진입으로 보고 방금 켠 저장 모드를 즉시 꺼버린다.
      suppressNextIdleRef.current = true
      lastSyncedKeywordRef.current = ''
      setKeyword('')
      setSearchKeyword('')
      setResultSheetHeight((current) =>
        parseSheetDvh(current) < parseSheetDvh(MAP_RESULT_SHEET_HEIGHTS.HALF) ? MAP_RESULT_SHEET_HEIGHTS.HALF : current,
      )
      setSearchParams(
        (prevParams) =>
          updateMapSearchParams(prevParams, (nextParams) => {
            nextParams.delete('keyword')
            nextParams.delete('selectedId')
            nextParams.delete('sheet')
          }),
        { replace: true },
      )
      return
    }

    // 저장 모드 해제: 지금 보고 있는 지도 영역 기준으로 주변 매장을 다시 검색한다.
    const viewport = viewportRef.current

    if (viewport) {
      const nextArea = createSearchAreaFromViewport(viewport)
      setSearchArea(nextArea)
      syncSearchAreaToUrl(nextArea, viewport.zoom, { enableMapScopedSearch: true })
    }
  }, [isSignIn, setSearchParams, syncSearchAreaToUrl])

  const handleCloseLoginModal = useCallback(() => {
    setIsLoginModalOpen(false)
  }, [])

  const handleNavigateLoginPage = useCallback(() => {
    setIsLoginModalOpen(false)
    goToLogin()
  }, [goToLogin])

  return {
    initialCenter,
    initialZoom,
    keyword,
    setKeyword,
    ramenyaList,
    resultItems,
    selectedId: effectiveSelectedId,
    selectedRamenya,
    markerData,
    isLoading,
    filterOptions,
    setFilterOptions,
    detail: detailQuery.data,
    detailReviews,
    detailSheetId,
    isDetailSheetOpen,
    isDetailLoading: detailQuery.isFetching,
    isDetailError: detailQuery.isError,
    isDetailReviewsLoading: detailReviewsQuery.isFetching,
    isDetailReviewsError: detailReviewsQuery.isError,
    needsRefresh: needsRefresh && !isSavedMode,
    currentLocation,
    focusRequest: mapFocusRequest,
    resultSheetHeight,
    setResultSheetHeight,
    shouldShowCurrentLocationButton,
    currentLocationButtonBottom,
    focusOffsetRatio,
    bookmarkedIds,
    isSavedMode,
    isLoginModalOpen,
    calendarAddTarget,
    todayVisitDate,
    handleBookmarkToggle,
    handleCalendarAddOpen,
    handleCalendarAddClose,
    handleNavigateCalendarPage,
    handleToggleSavedMode,
    handleCloseLoginModal,
    handleNavigateLoginPage,
    handleSearchBack,
    handleMapReady,
    handleMapIdle,
    handleMapFocusMove,
    handleRefresh,
    handleKeywordSelect,
    handleKeywordClear,
    handleMarkerClick: setSelectedRamenya,
    handleResultClick: setSelectedRamenya,
    handleOpenDetailSheet: openDetailSheet,
    handleCloseDetailSheet: closeDetailSheet,
    handleCurrentLocationClick,
  }
}

export type { MapRamenya }
