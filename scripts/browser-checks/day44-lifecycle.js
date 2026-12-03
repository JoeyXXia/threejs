async (page) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 2, mobile: false });
  await page.reload();
  const canvas = page.locator('canvas');
  const settled = () => page.waitForSelector('canvas[data-camera-transition="idle"]');
  const stats = () => page.evaluate(() => window.day43.observe());
  const drained = () => page.waitForFunction(() => Object.values(window.day43.live()).every((count) => count === 0));
  const quality = (value) => page.getByLabel('Fixture quality').selectOption(value);
  const samples = [];
  for (let cycle = 0; cycle < 6; cycle++) {
    await settled();
    const data = await stats();
    if (data.dpr !== 1.5 || !data.shadows || data.labels !== 0 || data.live.shadowTargets !== 1 || data.live.contexts !== 1)
      throw new Error('Standard preset not applied: ' + JSON.stringify(data));
    samples.push(data);
    await page.getByRole('button', { name: 'Unmount', exact: true }).click();
    await canvas.waitFor({ state: 'detached' });
    await drained();
    await page.getByRole('button', { name: 'Mount', exact: true }).click();
  }
  if (samples.some((s) => JSON.stringify(s) !== JSON.stringify(samples[0]))) throw new Error('Resource footprint changed between mounts');
  await settled();
  await stats();
  await quality('high');
  await page.waitForFunction(() => document.querySelectorAll('.scene-slot-label').length === 8);
  const high = await stats();
  if (high.dpr !== 2 || !high.shadows) throw new Error('High quality DPR or shadows not applied');
  await quality('low');
  await page.waitForFunction(() => document.querySelector('canvas')?.width === 960 && !document.querySelector('.scene-slot-label'));
  await page.waitForFunction(() => window.day43.live().shadowTargets === 0);
  const low = await stats();
  if (low.dpr !== 1 || low.shadows || low.labels !== 0 || low.live.contexts !== 1) throw new Error('Low quality settings not applied');
  const p = await page.evaluate(() => window.day43.point('slot-20'));
  await page.mouse.click(p.x, p.y);
  await page.waitForFunction(() => document.querySelector('[data-testid="picked"]')?.textContent === 'slot-20');
  await page.getByRole('button', { name: 'Unmount', exact: true }).click();
  await drained();
  return { passed: true, devicePixelRatio: 2, samples, high, low, afterUnmount: await page.evaluate(() => window.day43.live()) };
}
