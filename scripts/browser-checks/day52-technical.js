async (page) => {
  const origin = 'http://127.0.0.1:18448';
  if (new URL(page.url()).origin !== origin) throw new Error('Day52 isolated QA only');
  const ensure = (value, label) => { if (!value) throw new Error(label); };
  const caption = async (label, ms) => {
    await page.evaluate((text) => {
      document.getElementById('day52-caption')?.remove();
      const bar = document.createElement('div');
      bar.id = 'day52-caption';
      bar.textContent = 'WarehouseTwin · 86d8a0c · 合成 QA | ' + text;
      bar.style.cssText = 'all:initial;box-sizing:border-box;display:block;position:fixed;top:auto;height:auto;max-height:90px;bottom:12px;left:18px;right:18px;padding:14px;z-index:9999;background:#153a31;color:white;border-radius:8px;font:20px sans-serif;pointer-events:none';
      document.body.append(bar);
    }, label);
    // Reading time only; all state transitions are separately asserted.
    await page.waitForTimeout(ms);
  };
  const status = (value) => page.locator(`[data-testid="warehouse-realtime"][data-status="${value}"]`);
  const socket = [];
  page.on('websocket', (ws) => { if (new URL(ws.url()).pathname === '/socket.io/') socket.push(ws); });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto(origin + '/warehouses/10000000-0000-4000-8000-000000000001/20000000-0000-4000-8000-000000000001');
  await status('connected').waitFor();
  const [, space, warehouse] = new URL(page.url()).pathname.split('/').filter(Boolean);
  const base = `${origin}/api/spaces/${space}/warehouses/${warehouse}/`;
  const get = async (p) => { const r = await page.request.get(base + p); ensure(r.ok(), p + ': ' + r.status()); return r.json(); };
  const reason = 'Day52 synthetic demo';
  const command = () => ({ key: 'day52-' + Date.now() + '-' + Math.random().toString(36).slice(2), reason });
  const post = async (p, data) => {
    const r = await page.request.post(base + p, { data, headers: { 'X-Requested-With': 'WarehouseTwin' } });
    ensure(r.status() === 201, p + ': ' + r.status() + ' ' + await r.text());
    return r.json();
  };
  const waitRobot = async (condition) => {
    const end = Date.now() + 35000;
    while (Date.now() < end) {
      const state = await get('fleet');
      if (state.robots[0] && condition(state.robots[0])) return state;
      await page.waitForTimeout(55);
    }
    throw new Error('Expected software vehicle phase not reached');
  };
  await post('fleet/initialize', { count: 3, reason });
  const nav = page.getByTestId('navigation-status');
  await nav.waitFor();
  const edit = page.getByRole('form', { name: '修改通道封锁' });
  const setClosed = async (value) => {
    await edit.getByLabel('封锁格 X').fill('0');
    await edit.getByLabel('封锁格 Z').fill('0');
    await edit.locator('select[name=action]').selectOption(value ? 'CLOSE' : 'OPEN');
    await edit.getByLabel('封锁操作原因').fill(reason);
    const change = page.waitForResponse((r) => r.url() === base + 'fleet/navigation' && r.request().method() === 'POST');
    await edit.getByRole('button', { name: '提交地图变更' }).click();
    ensure((await change).ok(), 'Map change rejected');
    await page.waitForFunction((closed) => document.querySelector('[data-testid=navigation-status]')?.textContent.includes(closed ? '(0,0)' : '无'), value);
  };
  await setClosed(true);
  await nav.scrollIntoViewIfNeeded();
  await caption('01 实时：操作员封锁空闲格 (0,0)，新地图修订已确认', 18000);

  // Prepare a one-piece task via real QA API; force no invented business state.
  const pick = (await get('outbound-orders')).recommendations[0];
  const order = await post('outbound-orders', { ...command(), skuId: pick.skuId, batchId: pick.batchId, quantity: 1 });
  const [allocation] = (await post('outbound-orders/' + order.id + '/allocate', command())).allocations;
  const stagingLocationId = (await get('simulation')).staging[0].id;
  const claim = await post('fleet/assign', { robotId: 'robot-1', allocationId: allocation.id, stagingLocationId, reason });
  const act = (action) => post('fleet/control', { robotId: 'robot-1', expectedTaskId: claim.id, action, reason });
  await caption('02 已用 QA 命令建立一件预占并分配，等待真实取货', 0);
  await waitRobot((robot) => robot.carrying && robot.phase === 'TRANSPORT');
  const paused = await act('FAULT');
  const fault = paused.robots[0];
  ensure(fault.carrying && fault.recoveryStatus === 'NEEDS_RECOVERY', 'Expected loaded fault');
  const transit = (await get('inventory')).balances.filter((row) => row.transit).reduce((sum, row) => sum + row.onHand, 0);
  ensure(transit === 1 && (await get('wms/reconcile')).consistent, 'Transit cargo or ledger diverged');
  const alert = page.getByRole('alert').filter({ hasText: 'NEEDS_RECOVERY' }).first();
  await alert.scrollIntoViewIfNeeded();
  await caption('03 带货故障：TRANSIT 仍有 1 件，对账一致；车辆不凭空卸货', 20000);
  await page.screenshot({ path: 'day52-loaded.png' });

  try {
    await page.context().setOffline(true);
    await status('offline').waitFor();
    await status('offline').scrollIntoViewIfNeeded();
    ensure(await page.getByRole('button', { name: '确认分配到车辆' }).isDisabled(), 'Offline write control enabled');
    await caption('04 浏览器受控断网：保留最后确认数据，禁用场景写入', 14000);
  } finally { await page.context().setOffline(false); }
  await status('connected').waitFor();
  await caption('05 重新连接已确认；维修继续同一软件运输任务', 11000);
  await act('REPAIR');
  const completed = await waitRobot((robot) => robot.phase === 'COMPLETED');
  await setClosed(false);
  ensure((await get('wms/reconcile')).consistent, 'Recovery ledger mismatch');
  await caption('06 原任务已完成暂存，解封已确认；暂存不是发运', 13000);

  let writes = 0;
  page.on('request', (request) => { if (request.url().startsWith(base) && !['GET', 'HEAD'].includes(request.method())) writes++; });
  const prior = socket.findLast((s) => !s.isClosed());
  ensure(prior, 'Missing confirmed socket');
  const closed = prior.waitForEvent('close', { timeout: 6000 });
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
  ensure(last > first && writes === 0 && socket.every((s) => s.isClosed()), 'Replay not ordered and isolated');
  await caption(`07 历史回放（只读）：tick ${first} → ${last}；关闭实时连接，不写业务`, 23000);
  await page.screenshot({ path: 'day52-replay.png' });
  await page.getByRole('link', { name: '返回实时仓库', exact: true }).click();
  await status('connected').waitFor();
  await page.getByRole('button', { name: '2D 库存列表', exact: true }).click();
  await page.getByRole('row').filter({ hasText: 'QC-01' }).first().waitFor();
  await caption('08 2D 替代路径。Day 46 单机报告：500 货位/5车帧间隔 p95 13.50ms；不是生产容量。', 27000);
  return { passed: true, transit, faultTick: paused.tick, completedTick: completed.tick, first, last, replayWrites: writes, reconnected: true, table2d: true };
}
