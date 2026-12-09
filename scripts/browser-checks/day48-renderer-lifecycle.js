async (page) => {
  if (page.url() !== 'http://127.0.0.1:18453/day48-qa.html') throw new Error('Day48 renderer fixture only');
  await page.waitForFunction(() => typeof window.day48Verify === 'function');
  const result = await page.evaluate(() => window.day48Verify());
  if (!result.samePixels || result.releasedA !== 1 || result.releasedOnRestore !== 1) throw new Error('Unexpected renderer lifecycle result');
  return result;
}
