async (page) => {
  const target = await page.getByRole('button', { name: 'all', exact: true }).count();
  if (target !== 1) throw new Error('Day43 fixture not found');
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByRole('button', { name: 'all', exact: true }).click();
  await page.waitForSelector('canvas[data-camera-transition="idle"]');
  const metrics = await page.evaluate(() => window.day43.measure());
  const pick = async (id, expected) => {
    const p = await page.evaluate((id) => window.day43.point(id), id);
    if (p.x < 0 || p.x > 960 || p.y < 20 || p.y > 701) throw new Error('Projected target outside fixture');
    await page.mouse.click(p.x, p.y);
    await page.waitForFunction((id) => document.querySelector('[data-testid="picked"]')?.textContent === id, expected);
  };
  const mode = async (name) => {
    await page.getByRole('button', { name, exact: true }).click();
    await page.waitForSelector('canvas[data-camera-transition="idle"]');
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  };
  await pick('slot-20', 'slot-20');
  await pick('slot-21', 'slot-21');
  const empty = await page.evaluate(() => window.day43.inspect('slot-21'));
  await mode('filtered');
  await pick('slot-21', 'slot-21');
  await pick('slot-20', 'none');
  await mode('reordered');
  await pick('slot-21', 'slot-21');
  await mode('rebuilt');
  await pick('slot-20', 'slot-20');
  await pick('slot-21', 'slot-21');
  await mode('recolored');
  await pick('slot-21', 'slot-21');
  const updated = await page.evaluate(() => window.day43.inspect('slot-21'));
  if (empty.color || updated.color) {
    if (!empty.highlight || !updated.highlight || !empty.color || !updated.color || empty.color === updated.color)
      throw new Error('Selection highlight or inventory color update missing');
  }
  return { metrics, picks: ['all:20,21', 'filtered:21,none', 'reordered:21', 'rebuilt:20,21', 'recolored:21'],
    colorProbe: { empty, updated } };
}
