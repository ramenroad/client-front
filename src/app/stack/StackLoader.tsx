import { LoadingLottie } from '@/shared/ui/lottie'
import { RaisingText } from '@/shared/ui/text'
import render from '@/shared/ui/render'

/** 액티비티 청크 로딩 폴백(구 RouteLoader). AppScreen 안에서 뜨므로 화면을 가득 채운다. */
export const StackLoader = () => {
  return (
    <LoaderScreen>
      <LoaderContent>
        <LoadingLottie />
        <LoaderText size={14} weight="m">
          페이지 로딩 중
        </LoaderText>
      </LoaderContent>
    </LoaderScreen>
  )
}

const LoaderScreen = render.section('flex min-h-full w-full flex-1 flex-col items-center justify-center bg-background')

// React는 폴백을 한 번 띄우면 청크가 바로 와도 0.3초쯤 남겨 둔다. 그동안 로더가 번쩍이지 않게 그 뒤에 보이게 한다.
const LoaderContent = render.div('flex flex-col items-center gap-12 animate-delayed-in')

const LoaderText = render.extend(RaisingText, 'text-muted')
