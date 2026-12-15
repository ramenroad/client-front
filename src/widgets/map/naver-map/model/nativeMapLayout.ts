export type MapRect = { x: number; y: number; width: number; height: number }

export type NativeMapLayout = { frame: MapRect; blocks: MapRect[] }

const MAX_DEPTH = 6

const toRect = (rect: DOMRect): MapRect => ({
  x: Math.round(rect.x),
  y: Math.round(rect.y),
  width: Math.round(rect.width),
  height: Math.round(rect.height),
})

/** 지도 화면 종이(paper) 뒤에 깔린 Stackflow의 dim. 화면 전체를 덮지만 지도 칸보다 아래에 그려진다. */
const findOwnDim = (hole: HTMLElement) =>
  hole
    .closest('[data-stackflow-component-name="AppScreen"]')
    ?.querySelector<HTMLElement>(':scope > [data-part="dim"]') ?? null

const intersects = (a: MapRect, b: MapRect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/**
 * 지도 칸 위에 얹힌 웹 요소의 자리를 모은다. 앱은 이 자리 밖을 누른 터치만 지도로 넘긴다.
 *
 * 지도 칸에서 body까지 올라가면서 그 길에 있지 않은 형제들을 본다. 검색창과 하단 시트 같은 지도 화면의 요소,
 * body에 붙는 모달과 토스트, 위에 쌓인 다른 화면이 모두 여기에 걸려서 요소마다 표시를 달지 않아도 된다.
 * 터치를 받지 않는 요소(pointer-events: none)와 크기가 없는 요소는 건너뛰고 그 자식을 본다.
 */
export const measureNativeMapLayout = (hole: HTMLElement): NativeMapLayout | null => {
  const holeRect = hole.getBoundingClientRect()
  if (holeRect.width === 0 || holeRect.height === 0) {
    return null // 다른 화면 밑에 깔려 display:none인 동안. 부른 쪽이 마지막 자리를 그대로 쓴다.
  }
  const frame = toRect(holeRect)
  const blocks: MapRect[] = []
  // 형제로만 보면 dim도 지도 칸을 통째로 덮는 요소라서, 넣으면 앱이 모든 터치를 웹으로 보내 지도가 움직이지 않는다.
  const ownDim = findOwnDim(hole)

  const visit = (element: Element, depth: number) => {
    if (element.checkVisibility && !element.checkVisibility()) {
      return
    }
    const style = getComputedStyle(element)
    if (style.visibility === 'hidden') {
      return
    }
    const rect = element.getBoundingClientRect()
    if (style.pointerEvents === 'none' || rect.width === 0 || rect.height === 0) {
      if (depth < MAX_DEPTH) {
        Array.from(element.children).forEach((child) => visit(child, depth + 1))
      }
      return
    }
    const block = toRect(rect)
    if (intersects(block, frame)) {
      blocks.push(block)
    }
  }

  for (let node: Element = hole; node.parentElement; node = node.parentElement) {
    Array.from(node.parentElement.children).forEach((sibling) => {
      if (sibling !== node && sibling !== ownDim) {
        visit(sibling, 0)
      }
    })
  }

  return { frame, blocks }
}

const clearBackground = (element: HTMLElement) => {
  const value = element.style.getPropertyValue('background')
  const priority = element.style.getPropertyPriority('background')
  element.style.setProperty('background', 'transparent', 'important')
  return () => {
    if (value) {
      element.style.setProperty('background', value, priority)
    } else {
      element.style.removeProperty('background')
    }
  }
}

/**
 * 지도 칸의 조상들이 칠한 배경을 비워서 웹뷰 밑에 깔린 네이티브 지도가 비쳐 보이게 한다. 되돌리는 함수를 돌려준다.
 */
export const openNativeMapHole = (hole: HTMLElement) => {
  const restores: Array<() => void> = []

  for (let node: HTMLElement | null = hole; node; node = node.parentElement) {
    restores.push(clearBackground(node))
  }

  // 화면 종이(paper) 뒤에 깔린 Stackflow의 dim은 조상이 아니라서 위에서 안 잡힌다. 종이가 투명해지면 지도 위에 회색으로 비친다.
  const dim = findOwnDim(hole)
  if (dim) {
    restores.push(clearBackground(dim))
  }

  return () => restores.forEach((restore) => restore())
}

const SPRITE_SCALE = 3

/**
 * SVG 루트의 width와 height를 바꾼다. viewBox는 그대로라 모양은 같고 그리는 크기만 커진다.
 * WebKit은 SVG 이미지를 이 크기로 먼저 그린 뒤 캔버스에서 늘려서, 원래 크기 그대로면 마커가 흐려진다.
 */
const resizeSvg = (svg: string, width: number, height: number) => {
  const doc = new DOMParser().parseFromString(svg.trim(), 'image/svg+xml')
  const root = doc.documentElement
  root.setAttribute('width', String(width))
  root.setAttribute('height', String(height))
  return new XMLSerializer().serializeToString(doc)
}

/** SVG를 PNG data URL로 바꾼다. 네이티브 지도가 마커 그림으로 쓴다. */
export const rasterizeSvg = (svg: string, width: number, height: number) =>
  new Promise<string>((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = width * SPRITE_SCALE
      canvas.height = height * SPRITE_SCALE
      const context = canvas.getContext('2d')
      if (!context) {
        reject(new Error('canvas 2d context를 만들지 못했습니다'))
        return
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/png'))
    }
    image.onerror = () => reject(new Error('마커 그림을 읽지 못했습니다'))
    const scaled = resizeSvg(svg, width * SPRITE_SCALE, height * SPRITE_SCALE)
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(scaled)}`
  })
