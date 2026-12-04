import { expect, it } from 'vitest';
import { staleDelay } from './runner-stale';

it('expires at the earlier of unchanged tick and old snapshot, without negative timers', () => {
  expect(staleDelay(1000, undefined, 1000)).toBe(1500);
  expect(staleDelay(1000, 2200, 2200)).toBe(300);
  expect(staleDelay(2000, 1200, 2500)).toBe(200);
  expect(staleDelay(1000, 2200, 2501)).toBe(0);
});
