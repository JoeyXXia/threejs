async (page) => {
  const origin = 'https://127.0.0.1:18447';
  if (new URL(page.url()).origin !== origin) throw new Error('Loopback candidate only');
  const opened = [];
  page.on('websocket', (socket) => { if (socket.url().startsWith('wss://127.0.0.1:18447/socket.io/')) opened.push(socket); });
  await page.goto(origin);
  await page.getByRole('heading', { name: '访客仓 A', exact: true }).waitFor();
  await page.locator('canvas[data-camera-transition="idle"]').waitFor();
  await page.locator('[data-testid="warehouse-realtime"][data-status="connected"]').waitFor();
  const active = opened.filter((socket) => !socket.isClosed()).length;
  if (active !== 1) throw new Error('Expected one authenticated WebSocket');
  const scene = page.url();
  const deep = scene + '/outbound';
  const title = page.getByRole('heading', { name: '访客仓 A · 出库与预占' });
  await page.goto(deep);
  await title.waitFor();
  await page.reload();
  await title.waitFor();
  if (!page.url().endsWith('/outbound')) throw new Error('Deep URL not preserved');
  return { authenticatedCanvas: true, wssConnectionsAtScene: active, deepRefresh: true };
}
