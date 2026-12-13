import { LevelBadge } from '@/entities/level/ui'
import { BottomPopupLayout, Popup } from '@/shared/ui/popup'
import render from '@/shared/ui/render'
import { useLevelUpSheet } from './useLevelUpSheet'

/** 앱 어디서든 레벨업 결과를 받으면 뜨는 바텀시트. App 루트에 한 번만 둔다. */
export const LevelUpSheet = () => {
  const { levelUp, tierMessage, close } = useLevelUpSheet()

  return (
    <Popup isOpen={Boolean(levelUp)} onClose={close} direction="bottom">
      {levelUp && (
        <SheetLayout>
          <Handle />
          <BadgeRow>
            <FromBadge level={levelUp.from} />
            <Arrow aria-hidden="true">›</Arrow>
            <LevelBadge level={levelUp.to} size="lg" />
          </BadgeRow>
          <Title>Lv.{levelUp.to} 달성!</Title>
          <Description>{tierMessage ?? '꾸준한 활동 고마워요'}</Description>
          <ConfirmButton type="button" onClick={close}>
            확인
          </ConfirmButton>
        </SheetLayout>
      )}
    </Popup>
  )
}

const SheetLayout = render.extend(BottomPopupLayout, 'items-center pt-12 pb-28')

const Handle = render.div('mb-24 h-4 w-36 rounded-full bg-gray-100')

const BadgeRow = render.div('flex items-center gap-10')

const FromBadge = render.extend(LevelBadge, 'opacity-45')

const Arrow = render.span('font-16-r text-gray-200')

const Title = render.h2('m-0 mt-16 font-20-b text-gray-900')

const Description = render.p('m-0 mt-6 font-14-r text-gray-500')

const ConfirmButton = render.button(
  'mt-20 h-52 w-full cursor-pointer rounded-12 border-none bg-orange font-16-b text-white',
)
