import type { CSSProperties } from 'react'
import { twMerge } from 'tailwind-merge'
import render from '@/shared/ui/render'
import { getLevelBadgeVariant, getLevelTier, normalizeLevel } from '../model'

type LevelBadgeSize = 'sm' | 'lg'

interface LevelBadgeProps {
  level?: number | null
  size?: LevelBadgeSize
  className?: string
}

const sizeClassName: Record<LevelBadgeSize, string> = {
  sm: 'h-18 gap-2 rounded-full px-6 text-[11px] leading-[18px]',
  lg: 'h-30 gap-4 rounded-full px-10 text-[16px] leading-[30px]',
}

const iconSize: Record<LevelBadgeSize, number> = { sm: 12, lg: 18 }

const getLevelBadgeStyle = (level: number) => {
  const tier = getLevelTier(level)
  const variant = getLevelBadgeVariant(level)

  if (variant === 'tint') {
    // 배경은 구간 색 10%, 글자는 구간 색
    return { variant, tier, style: { backgroundColor: `${tier.color}1A`, color: tier.color } satisfies CSSProperties }
  }

  return {
    variant,
    tier,
    style: {
      backgroundColor: tier.color,
      color: tier.solidTextColor,
      boxShadow: tier.borderColor ? `inset 0 0 0 1.5px ${tier.borderColor}` : undefined,
    } satisfies CSSProperties,
  }
}

export const LevelBadge = ({ level, size = 'sm', className }: LevelBadgeProps) => {
  const safeLevel = normalizeLevel(level)
  const { tier, style } = getLevelBadgeStyle(safeLevel)

  return (
    <BadgeWrapper className={twMerge(sizeClassName[size], className)} style={style} aria-label={`레벨 ${safeLevel}`}>
      {tier.icon === 'flame' && <FlameIcon size={iconSize[size]} />}
      {tier.icon === 'crown' && <CrownIcon size={iconSize[size]} color={tier.borderColor} />}
      Lv.{safeLevel}
    </BadgeWrapper>
  )
}

const FlameIcon = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M12 12c2 -2.96 0 -7 -1 -8c0 3.038 -1.773 4.741 -3 6c-1.226 1.26 -2 3.24 -2 5a6 6 0 1 0 12 0c0 -1.532 -1.056 -3.94 -2 -5c-1.786 3 -2.791 3 -4 2z"
      stroke="#FF7A2E"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

const CrownIcon = ({ size, color = '#FFD27A' }: { size: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 6l4 6l5 -4l-2 10h-14l-2 -10l5 4z" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const BadgeWrapper = render.span(
  'inline-flex shrink-0 items-center whitespace-nowrap font-bold tracking-[-0.02em] align-middle',
)
