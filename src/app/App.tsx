import { Stack } from './stack'
import MobileFrame from '@/widgets/app-shell/mobile-frame'
import { LevelUpSheet } from '@/widgets/level-up-sheet'

export function App() {
  return (
    <MobileFrame>
      <Stack />
      <LevelUpSheet />
    </MobileFrame>
  )
}
