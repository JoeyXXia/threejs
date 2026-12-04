const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runnerPulse } = require('../../apps/api/dist/simulation/runner-pulse');

test('Day45 runner reports a delayed wake and a slow pending sweep without overlapping or catching up', async () => {
  let time = 0, calls = 0, resolve;
  const events = [];
  const pulse = runnerPulse(() => { calls++; return new Promise((done) => { resolve = done; }); }, (e) => events.push(e), () => time);
  time = 550; pulse(); // expected first wake was 250
  time = 800; pulse();
  time = 1050; pulse(); // pending warning is rate-limited
  assert.equal(calls, 1);
  resolve();
  await new Promise(setImmediate);
  assert.deepEqual(events, [
    { signal: 'late-wakeup', elapsedMs: 300, budgetMs: 250 },
    { signal: 'pending-overrun', elapsedMs: 250, budgetMs: 250 },
    { signal: 'finished-overrun', elapsedMs: 500, budgetMs: 250 },
  ]);
  time = 1300; pulse();
  assert.equal(calls, 2);
  resolve();
});
