import assert from 'node:assert/strict';
import test from 'node:test';
import { MinQueue, reduceCursor } from './reference.mjs';

test('min-heap handles empty, interleaved and stable tied priorities', () => {
  const q = new MinQueue();
  assert.equal(q.pop(), undefined);
  q.push('a', 3); q.push('b', 1); q.push('c', 1);
  assert.deepEqual(q.pop(), { id: 'b', priority: 1 });
  q.push('d', -1);
  assert.deepEqual([q.pop(), q.pop(), q.pop()].map((x) => x.id), ['d', 'c', 'a']);
  assert.equal(q.pop(), undefined);
  assert.throws(() => q.push('bad', NaN), TypeError);
});

test('heap matches an independent stable sort over 256 fixed inputs', () => {
  const q = new MinQueue();
  const input = Array.from({ length: 256 }, (_, id) => ({ id, priority: (id * 73) % 29 }));
  for (const { id, priority } of input) q.push(id, priority);
  assert.deepEqual(input.map(() => q.pop()), [...input].sort((a, b) => a.priority - b.priority));
});

const cursor = (after, pending = [], resync = false) => ({ after, pending, resync });
test('duplicates and out-of-order events do not skip gaps or mutate old state', () => {
  const start = cursor(7);
  const p = reduceCursor(start, { type: 'events', seqs: [10, 7, 9, 10] });
  assert.deepEqual(start, cursor(7));
  assert.deepEqual(p, cursor(7, [9, 10]));
  assert.deepEqual(reduceCursor(p, { type: 'events', seqs: [8, 8] }), cursor(10));
});

test('bounded buffer fails closed; valid baseline restarts, old baseline does not', () => {
  const p = reduceCursor(cursor(7), { type: 'events', seqs: [12, 13, 14] }, 2);
  assert.deepEqual(p, cursor(7, [], true));
  assert.equal(reduceCursor(p, { type: 'events', seqs: [8] }), p);
  assert.equal(reduceCursor(p, { type: 'snapshot', watermark: 6 }), p);
  assert.deepEqual(reduceCursor(p, { type: 'snapshot', watermark: 10 }), cursor(10));
});

test('snapshot covers old events and drains still-buffered newer sequence', () => {
  const p = reduceCursor(cursor(4), { type: 'events', seqs: [6, 8, 9] });
  assert.deepEqual(reduceCursor(p, { type: 'snapshot', watermark: 7 }), cursor(9));
});
