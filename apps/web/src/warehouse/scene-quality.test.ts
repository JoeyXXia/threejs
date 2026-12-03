import { expect, it } from 'vitest';
import { labelLocations, sceneQuality } from './scene-quality';

it('prioritizes the visible selection, caps labels and omits rack labels by default', () => {
  const views = Array.from({ length: 20 }, (_, i) => ({ location: { id: String(i), rackId: i < 2 ? 'rack' : null } }));
  expect(labelLocations(views, '1', sceneQuality.low.labels)).toEqual([]);
  expect(labelLocations(views, '1', sceneQuality.standard.labels)).toEqual([views[1]]);
  expect(labelLocations(views, 'missing', sceneQuality.standard.labels)).toEqual([]);
  const high = labelLocations(views, '1', sceneQuality.high.labels);
  expect(high).toHaveLength(8);
  expect(high[0]).toEqual(views[1]);
  expect(high).not.toContain(views[0]);
});
