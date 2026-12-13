import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { expResultStore, getTierChangeMessage, type LevelUp } from '@/entities/level/model'
import { viewerQueryKeys } from '@/entities/viewer/api'

/**
 * 작성 API가 돌려준 XP 결과를 구독해서
 * - XP가 바뀌면 내 정보(레벨 카드) 쿼리를 무효화하고
 * - 레벨업이면 바텀시트를 띄운다.
 */
export const useLevelUpSheet = () => {
  const queryClient = useQueryClient()
  const [levelUp, setLevelUp] = useState<LevelUp | null>(null)

  useEffect(
    () =>
      expResultStore.subscribe((result) => {
        if (result.gained !== 0) {
          queryClient.invalidateQueries({ queryKey: viewerQueryKeys.all() })
        }
        if (result.levelUp) {
          setLevelUp(result.levelUp)
        }
      }),
    [queryClient],
  )

  return {
    levelUp,
    tierMessage: levelUp ? getTierChangeMessage(levelUp.from, levelUp.to) : null,
    close: () => setLevelUp(null),
  }
}
