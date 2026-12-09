async (page) => {
  const origin = 'http://127.0.0.1:18448';
  if (new URL(page.url()).origin !== origin) throw new Error('Day48 isolated QA only');
  const ensure = (value, label) => { if (!value) throw new Error(label); };
  const live = page.locator('[data-testid="warehouse-realtime"][data-status="connected"]');
  if (await page.getByLabel('密码', { exact: true }).isVisible()) {
    await page.getByLabel('密码', { exact: true }).fill('browser-fixture-only-2026');
    await page.getByRole('button', { name: '登录', exact: true }).click();
  }
  await live.waitFor();
  const match = /^\/warehouses\/([^/]+)\/([^/]+)$/.exec(new URL(page.url()).pathname);
  ensure(match, 'Expected the live warehouse route');
  const [, spaceId, warehouseId] = match;
  const route = origin + '/api/spaces/' + spaceId + '/warehouses/' + warehouseId + '/';
  const get = async (resource) => {
    const r = await page.request.get(route + resource);
    ensure(r.ok(), resource + ': ' + r.status()); return r.json();
  };
  const post = async (resource, data) => {
    for (let i = 0; i < 10; i++) {
      const r = await page.request.post(route + resource, { data, headers: { 'X-Requested-With': 'WarehouseTwin' } });
      if (r.status() === 201) return r.json();
      if (r.status() !== 409 || i === 9) throw new Error(resource + ': ' + r.status() + ' ' + await r.text());
      await page.waitForTimeout(75);
    }
  };
  const waitForRobot = async (predicate) => {
    for (let i = 0; i < 130; i++) {
      const robot = (await get('fleet')).robots[0];
      if (predicate(robot)) return robot;
      await page.waitForTimeout(280);
    }
    throw new Error('Fleet phase did not settle in isolated QA');
  };
  const reason = 'Day48 repeatable soak fixture';
  const command = () => ({ key: 'day48-' + Date.now() + '-' + Math.random().toString(36).slice(2), reason });
  let fleet = await get('fleet');
  if (!fleet.enabled) await post('fleet/initialize', { count: 3, reason });
  const pick = (await get('outbound-orders')).recommendations[0];
  ensure(pick, 'Out of synthetic stock');
  const order = await post('outbound-orders', { ...command(), skuId: pick.skuId, batchId: pick.batchId, quantity: 1 });
  const [allocation] = (await post('outbound-orders/' + order.id + '/allocate', command())).allocations;
  const staging = (await get('simulation')).staging[0].id;
  const claim = await post('fleet/assign', { robotId: 'robot-1', allocationId: allocation.id, stagingLocationId: staging, reason });
  fleet = await get('fleet');
  await post('fleet/navigation', { cells: [{ x: 0, z: 0 }], closed: true, expectedRevision: fleet.navigation.revision, reason });
  const action = (value) => post('fleet/control', { robotId: 'robot-1', expectedTaskId: claim.id, action: value, reason });
  await action('FAULT');
  const paused = await waitForRobot((r) => !!r.deviceFault);
  await page.waitForTimeout(1100);
  const held = await waitForRobot((r) => !!r.deviceFault);
  ensure(JSON.stringify(paused.to) === JSON.stringify(held.to), 'Paused pose drifted');
  await action('REPAIR');
  fleet = await get('fleet');
  await post('fleet/navigation', { cells: [{ x: 0, z: 0 }], closed: false, expectedRevision: fleet.navigation.revision, reason });
  await waitForRobot((r) => r.phase === 'COMPLETED');
  await post('outbound-orders/' + order.id + '/dispatch', command());

  const sockets = [];
  const observe = (ws) => { if (new URL(ws.url()).pathname === '/socket.io/') sockets.push(ws); };
  page.on('websocket', observe);
  const cdp = await page.context().newCDPSession(page);
  try {
    const replay = async () => {
      await page.getByRole('link', { name: '演示仓库 A 历史回放', exact: true }).click();
      await page.getByTestId('replay-position').waitFor();
      ensure(await page.getByRole('button', { name: '确认分配到车辆', exact: true }).count() === 0, 'Live write control in replay');
    };
    const returnLive = async () => {
      await page.getByRole('link', { name: '返回实时仓库', exact: true }).click();
      await live.waitFor();
      await page.locator('canvas[data-camera-transition="idle"]').waitFor();
    };
    await replay();
    await returnLive();
    const firstSocket = sockets.find((s) => !s.isClosed());
    ensure(firstSocket, 'Missing reentry subscription');
    const closed = firstSocket.waitForEvent('close', { timeout: 5000 });
    await replay();
    await closed;
    ensure(sockets.every((s) => s.isClosed()), 'Live subscription survived replay entry');
    await returnLive();
    ensure(sockets.filter((s) => !s.isClosed()).length === 1, 'Expected one subscription on live reentry');
    await cdp.send('Performance.enable');
    const { metrics } = await cdp.send('Performance.getMetrics');
    const { documents, nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
    // Keep raw counters and an additional post-GC baseline. This is not a page
    // reload, process restart, cache flush, or assumption about RSS returning.
    await cdp.send('HeapProfiler.collectGarbage');
    const retained = await cdp.send('Memory.getDOMCounters');
    const retainedMetrics = await cdp.send('Performance.getMetrics');
    const reconcile = await get('wms/reconcile');
    ensure(reconcile.consistent, 'Ledger reconciliation failed');
    fleet = await get('fleet');
    return { capturedAt: new Date().toISOString(), tick: fleet.tick, seq: fleet.watermark, order: order.id,
      jsHeapUsed: metrics.find((v) => v.name === 'JSHeapUsedSize')?.value, documents, nodes, jsEventListeners,
      retained: { ...retained, jsHeapUsed: retainedMetrics.metrics.find((v) => v.name === 'JSHeapUsedSize')?.value },
      liveSocketsOpenedDuringReentry: sockets.filter((s) => !s.isClosed()).length, canvases: await page.locator('canvas').count(),
      closedReopened: true, pausedResumed: true, replayReturned: true, replayClosedPreviousSocket: true, reconciled: true };
  } finally { page.off('websocket', observe); await cdp.detach(); }
}
