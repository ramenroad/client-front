import { useState } from 'react'
import {
  getLevelProgressRatio,
  getLevelTier,
  getRemainingExp,
  getRemainingReviewCount,
  type LevelProgress,
} from '@/entities/level/model'
import render from '@/shared/ui/render'
import { LevelGuideSheet } from './LevelGuideSheet'

interface MyLevelCardProps {
  progress: LevelProgress
}

const useMyLevelCard = (progress: LevelProgress) => {
  const tier = getLevelTier(progress.level)
  const ratio = getLevelProgressRatio(progress)

  return {
    nextLevel: progress.level + 1,
    expLabel: `${progress.exp.toLocaleString()} / ${progress.nextLevelExp.toLocaleString()} XP`,
    remainingLabel: `다음 레벨까지 ${getRemainingExp(progress).toLocaleString()}XP · 리뷰 약 ${getRemainingReviewCount(progress)}개`,
    barStyle: { width: `${Math.round(ratio * 100)}%`, backgroundColor: tier.borderColor ?? tier.color },
  }
}

export const MyLevelCard = ({ progress }: MyLevelCardProps) => {
  const [isGuideOpen, setIsGuideOpen] = useState(false)
  const { nextLevel, expLabel, remainingLabel, barStyle } = useMyLevelCard(progress)

  return (
    <CardWrapper>
      <TitleRow>
        <LevelTitle>
          Lv.{progress.level} → Lv.{nextLevel}
        </LevelTitle>
        <ExpText>{expLabel}</ExpText>
      </TitleRow>
      <ProgressTrack role="progressbar" aria-valuenow={progress.exp} aria-valuemin={progress.currentLevelExp} aria-valuemax={progress.nextLevelExp}>
        <ProgressFill style={barStyle} />
      </ProgressTrack>
      <BottomRow>
        <RemainingText>{remainingLabel}</RemainingText>
        <GuideButton type="button" onClick={() => setIsGuideOpen(true)}>
          XP 받는 법 ›
        </GuideButton>
      </BottomRow>
      <LevelGuideSheet isOpen={isGuideOpen} onClose={() => setIsGuideOpen(false)} />
    </CardWrapper>
  )
}

const CardWrapper = render.section('mt-12 flex w-full flex-col gap-10 rounded-12 bg-gray-50 px-16 py-16')

const TitleRow = render.div('flex items-center justify-between')

const LevelTitle = render.span('font-14-b text-gray-900')

const ExpText = render.span('font-12-r text-gray-500')

const ProgressTrack = render.div('h-8 w-full overflow-hidden rounded-full bg-gray-100')

const ProgressFill = render.div('h-full rounded-full transition-[width] duration-500')

const BottomRow = render.div('flex items-center justify-between gap-8')

const RemainingText = render.span('font-12-r text-gray-700')

const GuideButton = render.button('shrink-0 cursor-pointer border-none bg-transparent p-0 font-12-m text-orange')
