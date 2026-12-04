import { resolveEnv } from '@/shared/config'

type KakaoAuthorizeParams = {
  redirectUri: string
  throughTalk?: boolean
  state?: string
  scope?: string
}

type KakaoLink = {
  mobileWebUrl: string
  webUrl: string
}

export type KakaoShareDefaultPayload = {
  objectType: 'feed'
  content: {
    title: string
    description: string
    imageUrl?: string
    imageWidth?: number
    imageHeight?: number
    link: KakaoLink
  }
  buttons?: Array<{
    title: string
    link: KakaoLink
  }>
}

// 로그인과 공유가 쓰는 Kakao JavaScript SDK의 최소 표면.
export type KakaoSdk = {
  isInitialized: () => boolean
  init: (appKey: string) => void
  Auth: {
    authorize: (params: KakaoAuthorizeParams) => void
  }
  Share?: {
    sendDefault: (payload: KakaoShareDefaultPayload) => void
  }
}

const KAKAO_SDK_SCRIPT_ID = 'kakao-sdk-script'
const KAKAO_SDK_URL = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.5/kakao.min.js'
// 버전을 올리면 카카오 문서에 적힌 그 버전의 해시로 함께 바꾼다.
const KAKAO_SDK_INTEGRITY = 'sha384-dok87au0gKqJdxs7msEdBPNnKSRT+/mhTVzq+qOhcL464zXwvcrpjeWvyj1kCdq6'
const SDK_READY_TIMEOUT_MS = 5000

let kakaoSdkRequest: Promise<KakaoSdk | null> | null = null

const getKakaoSdk = () => (window as Window & { Kakao?: KakaoSdk }).Kakao

// 로그인과 공유에서만 쓰는 SDK다. index.html의 head에 동기로 두면 모든 화면의 첫 렌더가 이 스크립트를 기다려서 필요할 때 받는다.
const loadKakaoSdk = () => {
  const loadedSdk = getKakaoSdk()

  if (loadedSdk) {
    return Promise.resolve(loadedSdk)
  }

  kakaoSdkRequest ??= new Promise<KakaoSdk | null>((resolve) => {
    const script = document.createElement('script')

    script.id = KAKAO_SDK_SCRIPT_ID
    script.src = KAKAO_SDK_URL
    script.integrity = KAKAO_SDK_INTEGRITY
    script.crossOrigin = 'anonymous'
    script.async = true

    script.addEventListener('load', () => resolve(getKakaoSdk() ?? null), { once: true })
    script.addEventListener(
      'error',
      () => {
        script.remove()
        kakaoSdkRequest = null
        resolve(null)
      },
      { once: true },
    )

    document.head.appendChild(script)
  })

  return kakaoSdkRequest
}

// 느린 망에서 버튼을 누르고 한참 아무 반응이 없는 것보다 실패로 알리는 편이 낫다. 받던 스크립트는 계속 받아서 다시 누르면 바로 된다.
const waitForKakaoSdk = () =>
  Promise.race([
    loadKakaoSdk(),
    new Promise<null>((resolve) => {
      window.setTimeout(() => resolve(null), SDK_READY_TIMEOUT_MS)
    }),
  ])

export const isKakaoSdkConfigured = () => Boolean(resolveEnv('VITE_KAKAO_APP_KEY'))

/** 카카오 로그인이나 공유 버튼이 보일 때 부른다. 누른 뒤에 받기 시작하면 그만큼 반응이 늦는다. */
export const preloadKakaoSdk = () => {
  if (isKakaoSdkConfigured()) {
    void loadKakaoSdk()
  }
}

/** SDK를 받아 JavaScript 앱 키로 초기화한다. 키가 없거나 스크립트를 받지 못하면 null을 돌려준다. */
export const ensureKakaoInitialized = async (): Promise<KakaoSdk | null> => {
  const appKey = resolveEnv('VITE_KAKAO_APP_KEY')

  if (!appKey) {
    return null
  }

  const sdk = await waitForKakaoSdk()

  if (!sdk) {
    return null
  }

  if (!sdk.isInitialized()) {
    sdk.init(appKey)
  }

  return sdk.isInitialized() ? sdk : null
}
