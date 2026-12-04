import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { defineConfig, type Plugin } from 'vite'

const COMPRESSIBLE_FILE = /\.(?:js|css|svg|json|xml|txt)$/
const MIN_COMPRESS_BYTES = 1024

const listFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = join(dir, entry.name)
    return entry.isDirectory() ? listFiles(entryPath) : [entryPath]
  })

// 운영 컨테이너는 express만 설치해서 압축 미들웨어를 쓸 수 없다. 빌드할 때 .br과 .gz를 만들어 두면 server/index.js가 골라서 내보낸다.
const precompress = (): Plugin => ({
  name: 'raising:precompress',
  apply: 'build',
  writeBundle(options) {
    if (!options.dir) {
      return
    }

    listFiles(options.dir)
      .filter((file) => COMPRESSIBLE_FILE.test(file))
      .forEach((file) => {
        const source = readFileSync(file)

        if (source.length < MIN_COMPRESS_BYTES) {
          return
        }

        writeFileSync(
          `${file}.br`,
          brotliCompressSync(source, {
            params: {
              [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
              [constants.BROTLI_PARAM_SIZE_HINT]: source.length,
            },
          }),
        )
        writeFileSync(`${file}.gz`, gzipSync(source, { level: constants.Z_BEST_COMPRESSION }))
      })
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [tailwindcss(), react(), precompress()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: true, // LAN/실기기 접근 허용 (192.168.x.x:5173)
    proxy: {
      // dev: 프론트는 로컬, /api 요청만 실서버로 중계 → 페이지 입장에선 동일 출처라 CORS 없음.
      '/api': {
        target: 'https://ra-ising.com',
        changeOrigin: true,
        secure: true,
        cookieDomainRewrite: '', // 실서버 쿠키 Domain 제거 → 로컬 호스트에 저장
      },
    },
  },
})
