export const runnerPeriodMs = 250;
type Signal = 'late-wakeup' | 'pending-overrun' | 'finished-overrun';
type Observation = { signal: Signal; elapsedMs: number; budgetMs: number };

// Observe the scheduler without going around advance()'s PostgreSQL/lease fence.
export function runnerPulse(advance: () => Promise<void>, report: (event: Observation) => void, now = () => performance.now()) {
  let expected = now() + runnerPeriodMs;
  let pending: number | undefined;
  const lastReport = new Map<Signal, number>();
  const observe = (signal: Signal, elapsedMs: number, time: number) => {
    if (time - (lastReport.get(signal) ?? -Infinity) < 5000) return;
    lastReport.set(signal, time);
    report({ signal, elapsedMs: Math.round(elapsedMs), budgetMs: runnerPeriodMs });
  };
  return () => {
    const start = now();
    if (start - expected >= runnerPeriodMs) observe('late-wakeup', start - expected, start);
    expected = start + runnerPeriodMs; // Do not try to catch up missed steps.
    if (pending !== undefined) {
      if (start - pending >= runnerPeriodMs) observe('pending-overrun', start - pending, start);
      return;
    }
    pending = start;
    void advance().catch(() => { /* The runner retains the last confirmed checkpoint during outages. */ }).finally(() => {
      pending = undefined;
      const end = now();
      if (end - start >= runnerPeriodMs) observe('finished-overrun', end - start, end);
    });
  };
}
