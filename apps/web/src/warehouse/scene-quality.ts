export const sceneQuality = {
  low: { name: '低配', dpr: 1, shadows: false, labels: 0, zoneFill: false },
  standard: { name: '标准', dpr: [1, 1.5] as [number, number], shadows: true, labels: 1, zoneFill: true },
  high: { name: '高画质', dpr: [1, 2] as [number, number], shadows: true, labels: 8, zoneFill: true },
} as const;

export type SceneQuality = keyof typeof sceneQuality;

export function labelLocations<T extends { location: { id: string; rackId: string | null } }>(
  views: readonly T[], selected: string | null, limit: number,
): T[] {
  if (limit < 1) return [];
  const chosen = views.find(({ location }) => location.id === selected);
  const defaults = limit > 1 ? views.filter(({ location }) => location.rackId === null && location.id !== selected) : [];
  return [...(chosen ? [chosen] : []), ...defaults].slice(0, limit);
}
