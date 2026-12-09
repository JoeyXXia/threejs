async (page) => {
  const origin = 'https://127.0.0.1:18454';
  if (new URL(page.url()).origin !== origin) throw new Error('Isolated Day49 HTTPS candidate only');
  const ensure = (ok, label) => { if (!ok) throw new Error(label); };
  await page.goto(origin);
  const live = page.locator('[data-testid="warehouse-realtime"][data-status="connected"]');
  await live.waitFor();
  await page.locator('canvas[data-camera-transition="idle"]').waitFor();
  const init = page.getByRole('form', { name: '初始化多车', exact: true });
  const counts = await init.locator('select[name=count] option').evaluateAll((options) => options.map((o) => o.value));
  ensure(String(counts) === '3', 'Candidate offered a backend-rejected fleet size');
  const [, spaceId, warehouseId] = new URL(page.url()).pathname.split('/').filter(Boolean);
  const url = origin + '/api/spaces/' + spaceId + '/warehouses/' + warehouseId + '/fleet/';
  const headers = { 'X-Requested-With': 'WarehouseTwin' };
  const tooMany = await page.request.post(url + 'initialize', { headers, data: { count: 4, reason: 'RC guard check' } });
  ensure(tooMany.status() === 400, 'API no longer enforces the candidate fleet limit');
  await init.getByLabel('初始化原因').fill('Day49 候选验收');
  await init.getByRole('button', { name: '初始化多车模式' }).click();
  const fleet = page.getByTestId('fleet-status');
  await fleet.waitFor();
  ensure((await fleet.innerText()).includes('车数 3'), 'Allowed three-vehicle initialization failed');
  const absent = ['注入故障', '维修继续', '取消未取货运输', '提交地图变更', '保存单容量资源'];
  for (const name of absent) ensure(await page.getByRole('button', { name, exact: true }).count() === 0, name + ' should not appear available');
  await page.getByText('候选演示仅开放 3 台软件车。', { exact: false }).waitFor();
  await page.getByRole('button', { name: '确认分配到车辆' }).waitFor();
  const denied = [];
  for (const path of ['control', 'navigation', 'resources']) {
    const r = await page.request.post(url + path, { headers, data: {} });
    ensure(r.status() === 403, 'API candidate restriction lost: ' + path);
    denied.push(r.status());
  }
  return { passed: true, sizes: counts, unavailableButtons: absent.length, apiDenied: denied, normalAssignControlPresent: true };
}
