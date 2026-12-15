import { useLevelPolicyQuery } from '@/entities/level/api'
import type { ExpRule } from '@/entities/level/model'
import { LevelBadge } from '@/entities/level/ui'
import { BottomPopupLayout, Popup } from '@/shared/ui/popup'
import render from '@/shared/ui/render'

interface LevelGuideSheetProps {
  isOpen: boolean
  onClose: () => void
}

const SAMPLE_LEVELS = [1, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 200]

const getRuleAmountLabel = (rule: ExpRule) => {
  const bonus = rule.bonuses.reduce((sum, item) => sum + item.amount, 0)
  return bonus > 0 ? `+${rule.amount}~${rule.amount + bonus}` : `+${rule.amount}`
}

export const LevelGuideSheet = ({ isOpen, onClose }: LevelGuideSheetProps) => {
  const policyQuery = useLevelPolicyQuery({ enabled: isOpen })
  const rules = policyQuery.data?.rules ?? []

  return (
    <Popup isOpen={isOpen} onClose={onClose} direction="bottom">
      <SheetLayout>
        <SheetTitle>XP 받는 법</SheetTitle>
        <SheetDescription>활동할수록 레벨이 오르고, 레벨에 따라 배지 색이 바뀌어요.</SheetDescription>

        {policyQuery.isLoading && <StateText>불러오는 중...</StateText>}
        {policyQuery.isError && <StateText>정보를 불러오지 못했어요.</StateText>}

        <RuleList>
          {rules.map((rule) => (
            <RuleItem key={rule.action}>
              <RuleHead>
                <RuleTitle>{rule.description}</RuleTitle>
                <RuleAmount>{getRuleAmountLabel(rule)} XP</RuleAmount>
              </RuleHead>
              {rule.bonuses.map((bonus) => (
                <RuleSub key={bonus.description}>
                  · {bonus.description} +{bonus.amount} XP
                </RuleSub>
              ))}
              <RuleSub>· 하루 {rule.dailyLimitCount}번까지 받을 수 있어요</RuleSub>
              {rule.note && <RuleSub>· {rule.note}</RuleSub>}
            </RuleItem>
          ))}
        </RuleList>

        {policyQuery.data?.note && <SheetNote>{policyQuery.data.note}</SheetNote>}

        <BadgeSectionTitle>레벨 배지</BadgeSectionTitle>
        <BadgeList>
          {SAMPLE_LEVELS.map((level) => (
            <LevelBadge key={level} level={level} />
          ))}
        </BadgeList>

        <CloseButton type="button" onClick={onClose}>
          확인
        </CloseButton>
      </SheetLayout>
    </Popup>
  )
}

// 높이를 넘겨 스크롤할 때 flex 자식이 줄어들면 확인 버튼이 납작해져서, 자식은 제 높이를 지키고 시트가 스크롤되게 한다.
const SheetLayout = render.extend(BottomPopupLayout, 'max-h-[80vh] gap-12 overflow-y-auto pt-24 [&>*]:shrink-0')

const SheetTitle = render.h2('m-0 font-18-b text-gray-900')

const SheetDescription = render.p('m-0 font-14-r text-gray-500')

const StateText = render.p('m-0 py-20 text-center font-14-r text-gray-400')

const RuleList = render.div('mt-4 flex flex-col gap-10')

const RuleItem = render.div('flex flex-col gap-4 rounded-12 bg-gray-50 px-14 py-12')

const RuleHead = render.div('flex items-center justify-between gap-8')

const RuleTitle = render.span('font-14-m text-gray-900')

const RuleAmount = render.span('shrink-0 font-14-b text-orange')

const RuleSub = render.span('font-12-r text-gray-500')

const SheetNote = render.p('m-0 font-12-r text-gray-500')

const BadgeSectionTitle = render.span('mt-8 font-14-m text-gray-900')

const BadgeList = render.div('flex flex-wrap gap-6')

const CloseButton = render.button(
  'mt-12 h-52 w-full cursor-pointer rounded-12 border-none bg-orange font-16-b text-white',
)
