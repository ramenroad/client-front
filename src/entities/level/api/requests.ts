import { apiClient } from '@/shared/api'
import type { LevelPolicy } from '../model'

export const levelApi = {
  getPolicy() {
    return apiClient.get<LevelPolicy>('/level/policy')
  },
}
