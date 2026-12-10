async (page) => {
  const origin = 'http://127.0.0.1:18146';
  if (new URL(page.url()).origin !== origin) throw new Error('Isolated Day50 network QA only');
  const response = await page.request.post(origin + '/api/auth/login', {
    headers: { 'X-Requested-With': 'WarehouseTwin' },
    data: { email: 'admin@demo.local', password: 'browser-fixture-only-2026' },
  });
  const status = response.status();
  await response.dispose();
  if (status !== 201) throw new Error('Isolated QA sign-in failed: ' + status);
  return { signedIn: true };
}
