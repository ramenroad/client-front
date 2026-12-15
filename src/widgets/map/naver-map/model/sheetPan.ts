export const DEFAULT_ZOOM = 14

// 하단시트가 쓰는 기준과 동일하게 동적 뷰포트 높이를 사용한다.
export const getViewportHeight = () => window.visualViewport?.height || window.innerHeight

// 시트 높이 변화가 이보다 작으면 팬하지 않는다 — 눈에 띄지도 않는 이동으로 지도가 들썩이는 것을 막는다.
export const MIN_SHEET_PAN_PX = 2

// 화면 수직 픽셀 거리를 위도 차이로 환산한다(웹 메르카토르 근사, 줌이 클수록 1px당 위도 차가 작다).
const EQUATOR_METERS_PER_PIXEL_AT_ZOOM_0 = 156543.03392
const METERS_PER_LATITUDE_DEGREE = 111_320
export const pixelsToLatitudeDelta = (latitude: number, pixels: number, zoom: number) => {
  const metersPerPixel = (EQUATOR_METERS_PER_PIXEL_AT_ZOOM_0 * Math.cos((latitude * Math.PI) / 180)) / 2 ** zoom
  return (pixels * metersPerPixel) / METERS_PER_LATITUDE_DEGREE
}
