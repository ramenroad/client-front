import type { Meta, StoryObj } from '@storybook/react-vite'

import { LevelBadge } from './LevelBadge'

const meta = {
  title: 'entities/LevelBadge',
  component: LevelBadge,
  tags: ['autodocs'],
} satisfies Meta<typeof LevelBadge>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  args: { level: 1 },
}

export const Solid: Story = {
  args: { level: 37 },
}

export const Master: Story = {
  args: { level: 112 },
}

export const Legend: Story = {
  args: { level: 214 },
}

export const Large: Story = {
  args: { level: 40, size: 'lg' },
}

const ALL_LEVELS = [1, 4, 5, 9, 10, 14, 15, 19, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 150, 200, 999]

export const AllTiers: Story = {
  args: { level: 1 },
  render: () => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxWidth: 360 }}>
      {ALL_LEVELS.map((level) => (
        <LevelBadge key={level} level={level} />
      ))}
    </div>
  ),
}
