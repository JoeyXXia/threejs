import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

// Use a fresh Chrome without Playwright/Inspector DOM tracking. Never enable the
// CDP DOM domain or fetch Node handles. Keep only by-value primitive results.
const origin = process.argv[2];
assert.ok(['http://127.0.0.1:18448', 'http://127.0.0.1:18452'].includes(origin), 'Isolated QA origin required');
const noWebgl = process.argv.includes('--no-webgl');
const executable = process.env.CHROME_EXECUTABLE ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = mkdtempSync(join(tmpdir(), 'warehouse-day48-cdp-'));
const chrome = spawn(executable, ['--headless=new', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1',
  '--user-data-dir=' + profile, '--no-first-run', ...(noWebgl ? ['--disable-webgl'] : []), 'about:blank'], { windowsHide: true, stdio: 'ignore' });
let launchError;
chrome.once('error', (error) => { launchError = error; });
let ws;
let sequence = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence;
  const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + ' timed out')); }, 7000);
  pending.set(id, (data) => {
    clearTimeout(timer);
    if (data.error) reject(new Error(method + ' failed'));
    else resolve(data.result);
  });
  ws.send(JSON.stringify({ id, method, params }));
});
async function value(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error('Browser evaluation failed');
  return result.result.value;
}
async function until(expression) {
  for (let i = 0; i < 120; i++) {
    try { if (await value(expression)) return; } catch { /* navigation in progress */ }
    await delay(100);
  }
  throw new Error('Expected route or scene did not load');
}
async function connect(url) {
  ws = new WebSocket(url);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true });
  });
  ws.addEventListener('message', (event) => {
    const data = JSON.parse(event.data);
    const finish = pending.get(data.id);
    if (finish) { pending.delete(data.id); finish(data); }
  });
}
try {
  let port;
  for (let i = 0; !port && i < 100; i++) {
    if (launchError) throw launchError;
    try { port = Number(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split(/\r?\n/)[0]); } catch { await delay(100); }
  }
  assert.ok(port, 'Chrome did not create the debugging port');
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const debuggerUrl = targets.find((target) => target.type === 'page').webSocketDebuggerUrl;
  await connect(debuggerUrl);
  await send('Page.navigate', { url: origin });
  await until('location.origin === ' + JSON.stringify(origin));
  assert.equal(await value(`fetch('/api/auth/login', {method:'POST', headers:{'X-Requested-With':'WarehouseTwin','Content-Type':'application/json'},
    body:JSON.stringify({email:'admin@demo.local',password:'browser-fixture-only-2026'})}).then(r=>r.status)`), 201);
  const account = '/account';
  const scene = '/warehouses/10000000-0000-4000-8000-000000000001/20000000-0000-4000-8000-000000000001';
  const sceneReady = noWebgl ? `!!document.querySelector('section[aria-label="仓库场景"] .scene-fallback[role="alert"]')`
    : `!!document.querySelector('canvas[data-camera-transition="idle"]')`;
  await send('Page.navigate', { url: origin + scene });
  await until(sceneReady);
  const rows = [];
  const click = async (path) => assert.equal(await value(`(() => {
    const link = Array.from(document.querySelectorAll('a')).find(a=>a.getAttribute('href')===${JSON.stringify(path)});
    if (!link) return false; link.click(); return true;
  })()`), true);
  for (let i = 0; i <= 12; i++) {
    if (i) {
      await click(account);
      await until(`location.pathname === '/account' && !document.querySelector('canvas')`);
      await click(scene);
      await until(sceneReady);
    }
    await delay(750);
    await send('HeapProfiler.collectGarbage');
    rows.push(await send('Memory.getDOMCounters'));
  }
  const closed = new Promise((resolve) => { ws.addEventListener('close', resolve, { once: true }); });
  ws.close();
  await closed;
  await delay(750);
  await connect(debuggerUrl);
  await send('HeapProfiler.collectGarbage');
  const afterDebuggerReconnect = await send('Memory.getDOMCounters');
  const fiberRoots = noWebgl ? undefined : await value(`(async () => {
    const mark = performance.getEntriesByType('resource').find(e => /@react-three_fiber\\.js/.test(e.name));
    return mark ? (await import(mark.name))._roots?.size : undefined;
  })()`);
  console.log(JSON.stringify({ origin, noWebgl, transitions: rows.length - 1, rows, afterDebuggerReconnect, fiberRoots }));
} finally {
  if (ws?.readyState === WebSocket.OPEN) {
    // Closing can end the transport before a corresponding reply.
    ws.send(JSON.stringify({ id: ++sequence, method: 'Browser.close' }));
    await delay(500);
    ws.close();
  }
  if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill();
}
