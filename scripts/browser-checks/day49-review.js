async (page) => {
  const origin = 'http://127.0.0.1:15174';
  if (new URL(page.url()).origin !== origin) throw new Error('Isolated Day49 QA only');
  const ensure = (ok, label) => { if (!ok) throw new Error(label); };
  const scope = '/10000000-0000-4000-8000-000000000001/20000000-0000-4000-8000-000000000001';
  const scene = origin + '/warehouses' + scope;
  const snapshot = origin + '/api/spaces' + scope.replace(/\/([^/]+)$/, '/warehouses/$1') + '/snapshot';
  const login = await page.request.post(origin + '/api/auth/login', { data: { email: 'admin@demo.local', password: 'browser-fixture-only-2026' },
    headers: { 'X-Requested-With': 'WarehouseTwin' } });
  ensure(login.status() === 201, 'Fresh QA session required');
  await login.dispose();

  const status = (s) => page.locator('[data-testid="warehouse-realtime"][data-status="' + s + '"]');
  const sockets = [];
  page.on('websocket', (s) => { if (s.url().startsWith('ws://127.0.0.1:15174/socket.io/')) sockets.push(s); });
  const gate = Promise.withResolvers(), reached = Promise.withResolvers();
  await page.route(snapshot, async (route) => {
    reached.resolve();
    await gate.promise;
    await route.continue();
  }, { times: 1 });
  await page.goto(scene);
  try {
    await status('syncing').waitFor();
    await page.getByText('还没有可显示的确认快照。').waitFor();
    let timer;
    try {
      await Promise.race([reached.promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Snapshot did not start')), 6000); })]);
    } finally { clearTimeout(timer); }
    ensure(await page.locator('canvas').count() === 0, 'Loader rendered unconfirmed inventory');
  } finally { gate.resolve(); }
  await status('connected').waitFor();
  const metrics = page.getByLabel('库存汇总', { exact: true });
  const confirmed = await metrics.innerText();
  await page.route(snapshot, (route) => route.fulfill({ status: 503, json: { message: 'injected QA outage' } }), { times: 1 });
  const refresh = page.getByRole('button', { name: '刷新数据', exact: true });
  await refresh.click();
  await status('stale').waitFor();
  ensure((await status('stale').innerText()).includes('请重试'), 'Stale state lacked a next step');
  ensure(await metrics.innerText() === confirmed, 'Unconfirmed data replaced the last good stock');
  ensure(await page.getByRole('button', { name: '初始化多车模式' }).isDisabled(), 'Write controls stayed active with stale stock');
  await refresh.click();
  await status('connected').waitFor();

  let replayWrites = 0;
  const watch = (request) => { if (request.url().startsWith(origin + '/api/') && !['GET', 'HEAD'].includes(request.method())) replayWrites++; };
  page.on('request', watch);
  const previous = sockets.findLast((s) => !s.isClosed());
  ensure(previous, 'No authenticated link before replay');
  const closed = previous.waitForEvent('close', { timeout: 6000 });
  await page.getByRole('link', { name: '演示仓库 A 历史回放', exact: true }).click();
  await closed;
  const range = await page.evaluate(() => {
    const display = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 19);
    return [display(Date.now() - 60 * 60 * 1000), display(Date.now() + 60 * 1000)];
  });
  await page.getByLabel('开始（本机时间）').fill(range[0]);
  await page.getByLabel('结束（本机时间）').fill(range[1]);
  await page.getByRole('button', { name: '读取历史' }).click();
  await page.getByText('回放 · 只读', { exact: true }).waitFor();
  const timeline = page.getByRole('slider', { name: '时间轴' });
  await timeline.waitFor();
  const position = page.getByTestId('replay-position');
  const first = Number(await position.getAttribute('data-tick'));
  await timeline.press('End');
  const last = Number(await position.getAttribute('data-tick'));
  ensure(last > first && sockets.every((s) => s.isClosed()) && replayWrites === 0, 'Replay was not ordered or read-only');
  await page.getByRole('link', { name: '返回实时仓库', exact: true }).click();
  await status('connected').waitFor();
  page.off('request', watch);

  await page.getByRole('link', { name: 'QA 空库存仓库 VIEWER', exact: true }).click();
  await status('connected').waitFor();
  const empty = origin + '/api/spaces/10000000-0000-4000-8000-000000000001/warehouses/20000000-0000-4000-8000-000000000003/snapshot';
  const result = await page.request.get(empty);
  ensure(result.ok(), 'Expected real empty-warehouse snapshot');
  const body = await result.json();
  const onHand = await metrics.getByText('全仓现存', { exact: true }).locator('..').locator('strong').innerText();
  ensure(body.inventory.summary.onHand === 0 && /^0\s*件$/.test(onHand),
    'An empty warehouse was not distinguishable from a missing snapshot');
  ensure(await page.getByText('还没有可显示的确认快照。').count() === 0, 'Empty warehouse showed missing data');
  return { passed: true, loadingWithoutFakeStock: true, preservedDuring503: true, retry: true, firstTick: first, lastTick: last, replayWrites, emptyOnHand: 0 };
}
