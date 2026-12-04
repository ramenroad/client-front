import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const DIST_DIR = process.env.DIST_DIR ? path.resolve(process.env.DIST_DIR) : path.resolve(__dirname, '../dist')
const ASSETS_DIR = path.join(DIST_DIR, 'assets')
const INDEX_HTML = path.join(DIST_DIR, 'index.html')
const PORT = Number(process.env.PORT) || 3000
const SITE_ORIGIN = 'https://ra-ising.com'
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-image.png`
const DEFAULT_DESCRIPTION = '검증된 다양한 국내외 라멘 맛집 정보를 만나보세요.'

// 빌드 산출물의 index.html을 템플릿으로 메모리 캐싱 (배포 단위로 고정)
const template = fs.readFileSync(INDEX_HTML, 'utf-8')

// 서버 런타임에서 사용할 API 주소. Dockerfile에서 VITE_API_URL을 runner ENV로 전달.
const API_BASE_URL = (process.env.VITE_API_URL || process.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

const escapeHtml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const replaceMetaContent = (html, attr, key, value) => {
  const pattern = new RegExp(`(<meta ${attr}="${key}" content=")[^"]*(")`)
  return html.replace(pattern, `$1${escapeHtml(value)}$2`)
}

// 매장 상세 정보로 OG/트위터 메타와 타이틀을 주입한 HTML을 생성한다.
export const buildDetailHtml = (detail, id) => {
  const title = detail.name || '라이징'
  const description = detail.address || detail.region || DEFAULT_DESCRIPTION
  const image = detail.thumbnailUrl || DEFAULT_OG_IMAGE
  const url = `${SITE_ORIGIN}/detail/${encodeURIComponent(id)}`

  let html = template

  // 기본 1200x630 고정 치수는 동적 썸네일과 맞지 않으므로 상세 페이지에서는 제거
  html = html.replace(/\s*<meta property="og:image:(?:width|height)"[^>]*>/g, '')

  html = replaceMetaContent(html, 'property', 'og:title', title)
  html = replaceMetaContent(html, 'property', 'og:description', description)
  html = replaceMetaContent(html, 'property', 'og:image', image)
  html = replaceMetaContent(html, 'property', 'og:image:alt', title)
  html = replaceMetaContent(html, 'property', 'og:url', url)
  html = replaceMetaContent(html, 'property', 'og:type', 'article')
  html = replaceMetaContent(html, 'name', 'twitter:title', title)
  html = replaceMetaContent(html, 'name', 'twitter:description', description)
  html = replaceMetaContent(html, 'name', 'twitter:image', image)
  html = replaceMetaContent(html, 'name', 'twitter:image:alt', title)
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)} - 라이징</title>`)
  html = html.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${escapeHtml(url)}$2`)

  return html
}

// 매장 상세 API 조회. 실패/지연 시 null을 반환해 기본 메타로 폴백한다.
const fetchRamenyaDetail = async (id) => {
  if (!API_BASE_URL) {
    return null
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 2500)

  try {
    const response = await fetch(`${API_BASE_URL}/v1/ramenya/${encodeURIComponent(id)}`, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    })

    if (!response.ok) {
      return null
    }

    const detail = await response.json()

    // 예상 형태(name 보유)가 아니면 폴백
    return detail && typeof detail === 'object' && typeof detail.name === 'string' ? detail : null
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

const sendHtml = (res, html) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  // HTML이 캐시에 남으면 배포 뒤에도 이전 해시의 자산을 가리킨다. 매번 서버에 확인하게 한다.
  res.setHeader('Cache-Control', 'no-cache')
  res.send(html)
}

// 앞에 둔 것을 먼저 고른다.
const ENCODINGS = [
  { name: 'br', extension: '.br' },
  { name: 'gzip', extension: '.gz' },
]

const listFiles = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(dir, entry.name)
    return entry.isDirectory() ? listFiles(entryPath) : [entryPath]
  })

// 빌드(vite.config.ts의 precompress)가 만들어 둔 압축본을 URL 경로별로 모은다.
// 요청마다 파일이 있는지 확인하지 않으려고 기동할 때 한 번만 훑는다.
const collectPrecompressed = () => {
  const files = new Set(listFiles(DIST_DIR))
  const variants = new Map()

  files.forEach((file) => {
    const encodings = ENCODINGS.filter(({ extension }) => files.has(`${file}${extension}`))

    if (encodings.length > 0) {
      variants.set(`/${path.relative(DIST_DIR, file).split(path.sep).join('/')}`, encodings)
    }
  })

  return variants
}

const acceptsEncoding = (header, name) =>
  header.split(',').some((part) => {
    const [token, ...params] = part.split(';').map((value) => value.trim().toLowerCase())
    const quality = params.find((param) => param.startsWith('q='))

    return token === name && (!quality || Number(quality.slice(2)) > 0)
  })

const servePrecompressed = (variants) => (req, res, next) => {
  const encodings = variants.get(req.path)

  if (!encodings || (req.method !== 'GET' && req.method !== 'HEAD')) {
    next()
    return
  }

  res.vary('Accept-Encoding')

  const accepted = String(req.headers['accept-encoding'] || '')
  const encoding = encodings.find(({ name }) => acceptsEncoding(accepted, name))

  if (encoding) {
    // express.static은 Content-Type이 이미 있으면 확장자로 다시 정하지 않는다. 압축본이 octet-stream으로 나가지 않게 원본 확장자로 먼저 정한다.
    res.type(path.extname(req.path))
    res.setHeader('Content-Encoding', encoding.name)
    req.url = `${req.path}${encoding.extension}`
  }

  next()
}

export const createApp = () => {
  const app = express()

  // 매장 상세: 크롤러용 OG 메타 주입 (브라우저 탭 타이틀도 함께 보정)
  app.get('/detail/:id', async (req, res) => {
    const detail = await fetchRamenyaDetail(req.params.id)
    sendHtml(res, detail ? buildDetailHtml(detail, req.params.id) : template)
  })

  app.use(servePrecompressed(collectPrecompressed()))

  app.use(
    '/assets',
    // 파일 이름에 내용 해시가 들어 있어 내용이 바뀌면 주소도 바뀐다. 그래서 재검증 없이 1년 동안 캐시하게 한다.
    express.static(ASSETS_DIR, { index: false, immutable: true, maxAge: '1y' }),
    // 없는 해시를 SPA fallback의 HTML로 답하면 스크립트 자리에 HTML이 들어간다.
    (_req, res) => {
      res.status(404).end()
    },
  )

  // 정적 자산 서빙 (index.html은 위/아래에서 직접 처리하므로 자동 인덱스 비활성화)
  app.use(express.static(DIST_DIR, { index: false }))

  // SPA fallback: 나머지 모든 경로는 기본 index.html
  app.get('*', (_req, res) => {
    sendHtml(res, template)
  })

  return app
}

const isMain = import.meta.url === pathToFileURL(process.argv[1] || '').href

if (isMain) {
  createApp().listen(PORT, () => {
    console.log(`[server] listening on :${PORT} (api=${API_BASE_URL || 'unset'})`)
  })
}
