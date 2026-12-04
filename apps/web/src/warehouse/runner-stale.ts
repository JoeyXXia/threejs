import { useEffect, useRef, useState } from 'react';

export function staleDelay(progressAt: number, confirmedAt: number | undefined, now: number) {
  return Math.max(0, Math.min(progressAt, confirmedAt ?? Infinity) + 1500 - now);
}

export function useRunnerStale(active: boolean, progressKey: string, confirmedAt?: number) {
  const last = useRef<{ key: string; at: number } | null>(null);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!active) { last.current = null; setExpired(false); return; }
    const now = Date.now();
    if (last.current?.key !== progressKey) last.current = { key: progressKey, at: now };
    const delay = staleDelay(last.current.at, confirmedAt, now);
    setExpired(delay === 0);
    if (!delay) return;
    const timeout = setTimeout(() => setExpired(true), delay);
    return () => clearTimeout(timeout);
  }, [active, progressKey, confirmedAt]);
  return active && expired;
}
