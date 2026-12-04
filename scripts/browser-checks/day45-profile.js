async (page) => {
  const target = page.getByRole('link', { name: '演示仓库 A ADMIN', exact: true });
  await target.click();
  await page.locator('[data-testid="warehouse-realtime"][data-status="connected"]').waitFor();
  await page.waitForFunction(() => Number(document.querySelector('section[aria-label="仓库场景"]')?.dataset.panelCommits) > 0);
  const base = new URL(page.url()).origin + '/api' + new URL(page.url()).pathname.replace('/warehouses/', '/spaces/').replace(/\/([^/]+)$/, '/warehouses/$1');
  const timing = await page.evaluate(async (base) => {
    const node = document.querySelector('section[aria-label="仓库场景"]');
    const read = () => [Number(node.dataset.reactCommits), Number(node.dataset.panelCommits)];
    await new Promise((done) => setTimeout(done, 700));
    const from = performance.now(), before = read();
    await new Promise((done) => setTimeout(done, 3100));
    const after = read();
    const all = performance.getEntriesByType('resource').filter((r) => r.name.startsWith(base));
    const first = all.find((r) => new URL(r.name).pathname.endsWith('/snapshot'))?.startTime;
    const startup = first === undefined ? [] : all.filter((r) => r.startTime < from)
      .map((r) => ({ path: new URL(r.name).pathname.split('/').pop(), startOffsetMs: Math.round(r.startTime - first), ms: Math.round(r.duration) }));
    const requests = all.filter((r) => r.startTime >= from).map((r) => ({ path: new URL(r.name).pathname.split('/').pop(), ms: Math.round(r.duration) }));
    return { sampledMs: Math.round(performance.now() - from), warehouseCommits: after[0] - before[0],
      panelCommits: after[1] - before[1], requests, startup };
  }, base);
  if (!Number.isFinite(timing.panelCommits)) throw new Error('Missing React Profiler count');
  return timing;
}
