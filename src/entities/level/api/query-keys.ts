export const levelQueryKeys = {
  all: () => ['level'] as const,
  policy: () => [...levelQueryKeys.all(), 'policy'] as const,
}
