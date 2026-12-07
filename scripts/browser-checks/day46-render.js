async (page) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 2, mobile: false });
  await page.reload();
  await page.waitForSelector('canvas[data-camera-transition="idle"]');
  const result = await page.evaluate(() => window.day46.measure());
  if (result.elapsedMs < 60000 || result.frames < 2 || result.visibility !== 'visible' || !result.renderer
    || result.drawCallsP95 < 1 || result.dpr !== (result.quality === 'low' ? 1 : 1.5)) throw new Error(JSON.stringify(result));
  return { ...result, softwareRenderer: /swiftshader|llvmpipe|software/i.test(result.renderer) };
}
