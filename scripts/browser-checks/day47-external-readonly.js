async (page) => {
  // Operator first signs in with one of the dedicated synthetic visitor accounts.
  // This check issues no business writes and targets only the selected origin.
  const { origin, protocol } = new URL(page.url());
  if (protocol !== 'https:') throw new Error('Expected the operator-authorized HTTPS candidate');
  const me = await page.request.get(origin + '/api/auth/me', { maxRedirects: 0 });
  if (!me.ok()) throw new Error('Sign in to the candidate as a test guest before running the probe');
  const { user, warehouses } = await me.json();
  const visitor = /^guest-([ab])@demo\.local$/.exec(user.email)?.[1];
  if (!visitor || warehouses.length !== 1 || warehouses[0].role !== 'OPERATOR') {
    throw new Error('Expected one isolated OPERATOR warehouse in the synthetic visitor fixture');
  }
  const { spaceId, id, name } = warehouses[0];
  const suffix = visitor === 'a' ? '2' : '1';
  const otherSpace = '47000000-0000-4000-8000-00000000000' + suffix;
  const otherWarehouse = '47100000-0000-4000-8000-00000000000' + suffix;
  if (id === otherWarehouse || spaceId === otherSpace) throw new Error('Visitor grant is not isolated');
  const api = origin + '/api/spaces/';
  const own = await page.request.get(api + spaceId + '/warehouses/' + id + '/snapshot', { maxRedirects: 0 });
  const other = await page.request.get(api + otherSpace + '/warehouses/' + otherWarehouse + '/snapshot', { maxRedirects: 0 });
  if (own.status() !== 200 || other.status() !== 404) throw new Error('Expected only the authorized snapshot');

  const sockets = [];
  const observe = (ws) => {
    const endpoint = new URL(ws.url());
    if (endpoint.protocol === 'wss:' && endpoint.host === new URL(origin).host && endpoint.pathname === '/socket.io/') sockets.push(ws);
  };
  page.on('websocket', observe);
  try {
    const scene = origin + '/warehouses/' + spaceId + '/' + id;
    await page.goto(scene);
    if (page.url() !== scene) throw new Error('Scene URL was redirected');
    await page.getByRole('heading', { name, exact: true }).waitFor();
    await page.locator('canvas[data-camera-transition="idle"]').waitFor();
    await page.locator('[data-testid="warehouse-realtime"][data-status="connected"]').waitFor();
    if (new URL(page.url()).origin !== origin || !sockets.some((ws) => !ws.isClosed())) throw new Error('Expected a same-origin authenticated WSS connection');
    const deep = scene + '/outbound';
    await page.goto(deep);
    if (page.url() !== deep) throw new Error('Deep link was redirected');
    const heading = page.getByRole('heading', { name: name + ' · 出库与预占', exact: true });
    await heading.waitFor();
    await page.reload();
    await heading.waitFor();
    if (page.url() !== deep) throw new Error('Deep refresh lost the route');
    return { visitor: visitor.toUpperCase(), snapshot: own.status(), foreignSnapshot: other.status(), canvas: true, wss: true, deepRefresh: true };
  } finally {
    page.off('websocket', observe);
  }
}
