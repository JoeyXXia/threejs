async (page) => {
  const origin = new URL(page.url()).origin;
  if (!['http://127.0.0.1:18448', 'http://127.0.0.1:18452'].includes(origin)) throw new Error('Run only on isolated Day48 QA');
  const account = '/account';
  const scene = '/warehouses/10000000-0000-4000-8000-000000000001/20000000-0000-4000-8000-000000000001';
  const cdp = await page.context().newCDPSession(page);
  const samples = [];
  const click = (path) => page.evaluate((url) => {
    const link = document.querySelector('a[href="' + url + '"]');
    if (!(link instanceof HTMLAnchorElement)) throw new Error('Missing QA navigation link');
    link.click();
  }, path);
  const waitScene = async () => (await page.waitForFunction(() => !!document.querySelector('canvas[data-camera-transition="idle"]'))).dispose();
  const sample = async () => {
    await page.waitForTimeout(900);
    await cdp.send('HeapProfiler.collectGarbage');
    samples.push(await cdp.send('Memory.getDOMCounters'));
  };
  try {
    const login = await page.request.post(origin + '/api/auth/login', {
      data: { email: 'admin@demo.local', password: 'browser-fixture-only-2026' },
      headers: { 'X-Requested-With': 'WarehouseTwin' },
    });
    if (login.status() !== 201) throw new Error('QA login unsuccessful');
    await login.dispose();
    await page.goto(origin + scene);
    await waitScene();
    await sample();
    for (let i = 0; i < 5; i++) {
      await click(account);
      await (await page.waitForFunction(() => location.pathname === '/account' && !document.querySelector('canvas'))).dispose();
      await click(scene);
      await waitScene();
      await sample();
    }
    return { samples };
  } finally { await cdp.detach(); }
}
