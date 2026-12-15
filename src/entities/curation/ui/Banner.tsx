import { Autoplay } from 'swiper/modules'
import { Swiper, SwiperSlide } from 'swiper/react'
import 'swiper/css'
import 'swiper/css/autoplay'
import type { Banner as BannerItem } from '@/entities/curation/model'
import render from '@/shared/ui/render'

// 첫 장은 홈에 들어오자마자 보이는 가장 큰 이미지라서 다른 이미지보다 먼저 받는다.
const FIRST_BANNER_IMAGE_PROPS = { loading: 'eager', fetchPriority: 'high' } as const

interface BannerProps {
  banners: BannerItem[]
  currentIndex: number
  onBannerClick: (banner: BannerItem) => void
  onMoreClick: () => void
  onSlideChange: (index: number) => void
}

export const Banner = ({ banners, currentIndex, onBannerClick, onMoreClick, onSlideChange }: BannerProps) => {
  if (!banners.length) {
    return null
  }

  return (
    <Wrapper>
      <SwiperWrapper>
        <Swiper
          modules={[Autoplay]}
          spaceBetween={30}
          slidesPerView={1}
          autoplay={{
            delay: 3000,
            disableOnInteraction: false,
          }}
          onSlideChange={(swiper) => onSlideChange(swiper.activeIndex)}
        >
          {banners.map((banner, index) => (
            <SwiperSlide key={banner._id}>
              <BannerImage
                src={banner.bannerImageUrl}
                alt={banner.name}
                onClick={() => onBannerClick(banner)}
                {...(index === 0 ? FIRST_BANNER_IMAGE_PROPS : undefined)}
              />
            </SwiperSlide>
          ))}
        </Swiper>
      </SwiperWrapper>
      <BannerButtonWrapper onClick={onMoreClick}>
        <PresentNumber>{currentIndex + 1}</PresentNumber>
        <Divide>/</Divide>
        <TotalNumber>{banners.length} +</TotalNumber>
      </BannerButtonWrapper>
    </Wrapper>
  )
}

const Wrapper = render.div('relative flex w-full overflow-hidden')

const SwiperWrapper = render.div('relative aspect-[350/140] w-full min-w-0')

const BannerImage = render.img('w-full h-full object-cover rounded-8 cursor-pointer')

const BannerButtonWrapper = render.div(
  'flex items-center justify-center absolute bottom-12 right-12 bg-black/50 rounded-full pl-6 pr-4 z-10 cursor-pointer',
)

const PresentNumber = render.div('font-12-m text-white')

const Divide = render.div('font-12-m text-white/60')

const TotalNumber = render.div('font-12-m text-white/60')
