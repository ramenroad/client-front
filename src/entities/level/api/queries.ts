import { useApiQuery, type ApiQueryOptions } from '@/shared/api'
import type { LevelPolicy } from '../model'
import { levelQueryKeys } from './query-keys'
import { levelApi } from './requests'

export function useLevelPolicyQuery(options?: ApiQueryOptions<LevelPolicy>) {
  return useApiQuery<LevelPolicy>({
    queryKey: levelQueryKeys.policy(),
    queryFn: levelApi.getPolicy,
    staleTime: 1000 * 60 * 60,
    ...options,
  })
}
