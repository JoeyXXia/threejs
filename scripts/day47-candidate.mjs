import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const { io } = createRequire(new URL('../apps/web/package.json', import.meta.url))('socket.io-client');
const origin = new URL(process.env.DEMO_ORIGIN ?? 'https://127.0.0.1:18447');
assert.equal(origin.protocol, 'https:');
assert.ok(['127.0.0.1', 'localhost'].includes(origin.hostname), 'This mutating check is for a fresh loopback-only candidate');
const probeSplit = process.argv.includes('--verify-runner-split');
function candidateSimulator(operation) {
  execFileSync('docker', ['compose', '-f', 'infra/demo.compose.yaml', '-p', 'warehouse-day47-local', operation, 'simulator'],
    { stdio: 'ignore', timeout: 25000 });
}
const headers = { Origin: origin.origin, 'X-Requested-With': 'WarehouseTwin', 'Content-Type': 'application/json' };
async function request(path, cookie, body, extra = {}) {
  return fetch(new URL(path, origin), { method: body === undefined ? 'GET' : 'POST', signal: AbortSignal.timeout(6000),
    headers: { ...headers, Cookie: cookie ?? '', ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
async function expect(path, cookie, status, body, extra) {
  const r = await request(path, cookie, body, extra);
  assert.equal(r.status, status, path);
  return r;
}
async function login(name) {
  const r = await expect('/api/auth/login', null, 201, { email: `guest-${name}@demo.local`, password: process.env[`DEMO_GUEST_${name.toUpperCase()}_PASSWORD`] });
  const full = r.headers.get('set-cookie');
  assert.match(full, /HttpOnly; SameSite=Strict; Max-Age=1800; Secure/);
  const cookie = full.split(';')[0];
  const me = await (await expect('/api/auth/me', cookie, 200)).json();
  assert.equal(me.warehouses.length, 1);
  assert.equal(me.warehouses[0].role, 'OPERATOR');
  const { spaceId, id: warehouseId } = me.warehouses[0];
  return { cookie, scope: { spaceId, warehouseId }, base: `/api/spaces/${spaceId}/warehouses/${warehouseId}`,
    deep: `/warehouses/${spaceId}/${warehouseId}/outbound` };
}

await expect('/healthz', null, 200);
await expect('/api/auth/me', null, 401);
await expect('/socket.io/?EIO=4&transport=polling', null, 400);
const a = await login('a'), b = await login('b');
if (process.env.DEMO_BROWSER_STATE) {
  writeFileSync(process.env.DEMO_BROWSER_STATE, JSON.stringify({ cookies: [{
    name: 'wt_session', value: a.cookie.slice('wt_session='.length), domain: origin.hostname,
    path: '/', expires: -1, httpOnly: true, secure: true, sameSite: 'Strict',
  }], origins: [] }), { mode: 0o600, flag: 'wx' });
}
assert.notEqual(a.scope.spaceId, b.scope.spaceId);
assert.notEqual(a.scope.warehouseId, b.scope.warehouseId);
for (const [own, other] of [[a, b], [b, a]]) {
  await expect(own.base + '/snapshot', own.cookie, 200);
  await expect(other.base + '/snapshot', own.cookie, 404);
  await expect(other.base + '/fleet/initialize', own.cookie, 404, { count: 3, reason: 'QA' });
  const html = await (await expect(own.deep, own.cookie, 200)).text();
  const asset = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(asset, 'Deep route did not serve the built SPA shell');
  await expect(asset, null, 200);
  await expect('/assets/not-deployed.js', null, 404);
}
await expect('/api/auth/logout', a.cookie, 403, {}, { Origin: 'https://untrusted.invalid' });
const snapshot = async (guest, path) => (await expect(guest.base + path, guest.cookie, 200)).json();
const command = () => ({ key: randomUUID(), reason: 'Day47 fresh candidate QA' });
const prepare = async (guest) => {
  const source = (await snapshot(guest, '/outbound-orders')).recommendations[0];
  const order = await (await expect(guest.base + '/outbound-orders', guest.cookie, 201,
    { ...command(), skuId: source.skuId, batchId: source.batchId, quantity: 1 })).json();
  const allocation = await (await expect(guest.base + '/outbound-orders/' + order.id + '/allocate', guest.cookie, 201, command())).json();
  return { orderId: order.id, task: { allocationId: allocation.allocations[0].id,
    stagingLocationId: (await snapshot(guest, '/simulation')).staging[0].id, reason: command().reason } };
};

function connect(guest) {
  const socket = io(origin.origin, { path: '/socket.io', transports: ['websocket'], autoConnect: false,
    extraHeaders: { Cookie: guest.cookie, Origin: origin.origin }, timeout: 5000, reconnection: false });
  return socket;
}
async function opened(socket) {
  await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); socket.connect(); });
}
const first = connect(a), second = connect(b);
try {
  await Promise.all([opened(first), opened(second)]);
  assert.equal(first.io.engine.transport.name, 'websocket');
  assert.deepEqual(await first.timeout(5000).emitWithAck('warehouse:subscribe', b.scope), { ok: false, code: 'NOT_FOUND' });
  assert.deepEqual(await second.timeout(5000).emitWithAck('warehouse:subscribe', a.scope), { ok: false, code: 'NOT_FOUND' });
  for (const [socket, guest] of [[first, a], [second, b]]) {
    assert.equal((await socket.timeout(5000).emitWithAck('warehouse:subscribe', { ...guest.scope, telemetry: true })).ok, true);
  }
  let delivered = 0;
  first.on('warehouse:events', (payload, ack) => { if (payload.pose) delivered++; ack(true); });
  let leaked = 0;
  second.on('warehouse:events', (payload, ack) => { if (payload.warehouseId !== b.scope.warehouseId) leaked++; ack(true); });
  const legacy = await prepare(a);
  if (probeSplit) candidateSimulator('stop');
  try {
    await expect(a.base + '/simulation/start', a.cookie, 201, legacy.task);
    if (probeSplit) {
      const before = await snapshot(a, '/simulation');
      await delay(1100);
      const after = await snapshot(a, '/simulation');
      assert.equal(before.epoch, 0, 'Command API should not claim the fresh runtime');
      assert.equal(after.watermark, before.watermark, 'Tick advanced with simulator stopped');
    }
  } finally { if (probeSplit) candidateSimulator('start'); }
  const deadline = Date.now() + 30000;
  let robot;
  do {
    robot = (await snapshot(a, '/simulation')).runtime;
    if (robot?.phase === 'COMPLETED') break;
    await delay(500);
  } while (Date.now() < deadline);
  assert.equal(robot?.phase, 'COMPLETED');
  assert.ok(delivered > 0, 'No confirmed pose delivered through HTTPS WebSocket');
  await expect(a.base + '/outbound-orders/' + legacy.orderId + '/dispatch', a.cookie, 201, command());
  assert.equal(leaked, 0);
  assert.equal((await snapshot(b, '/simulation')).runtime, null);
  await expect(a.base + '/fleet/initialize', a.cookie, 400, { count: 5, reason: 'QA' });
  await expect(a.base + '/fleet/initialize', a.cookie, 201, { count: 3, reason: 'QA' });
  const bodies = [];
  for (let i = 1; i <= 3; i++) bodies.push({ ...(await prepare(a)).task, robotId: 'robot-' + i });
  const assign = async (body) => {
    for (let attempt = 0; attempt < 15; attempt++) {
      const r = await request(a.base + '/fleet/assign', a.cookie, body);
      if (r.status === 201) return { status: 201, claim: await r.json(), body };
      if (r.status === 429) {
        assert.match((await r.json()).message, /任务额度/);
        return { status: 429 };
      }
      assert.equal(r.status, 409, 'Unexpected assignment response');
      await delay(100);
    }
    throw new Error('Assignment did not settle with optimistic retries');
  };
  const outcomes = await Promise.all(bodies.map(assign));
  assert.deepEqual(outcomes.map((o) => o.status).sort(), [201, 201, 429]);
  const accepted = outcomes.find((o) => o.claim);
  assert.equal((await assign(accepted.body)).claim.id, accepted.claim.id);
  const layout = await snapshot(a, '/layout'), balance = await snapshot(a, '/inventory');
  const empty = layout.locations.find((l) => l.kind === 'STORAGE' && !balance.balances.some((v) => v.locationId === l.id && v.onHand > 0));
  const qc = layout.locations.find((l) => l.kind === 'QC');
  const sku = (await snapshot(a, '/outbound-orders')).recommendations[0].skuId;
  const inbound = await (await expect(a.base + '/inbound-orders', a.cookie, 201, { ...command(),
    skuId: sku, qcLocationId: qc.id, batchCode: 'DAY47-' + randomUUID(), quantity: 1, producedAt: null, expiresAt: null })).json();
  const receiptPath = a.base + '/inbound-orders/' + inbound.id;
  await expect(receiptPath + '/receive', a.cookie, 201, command());
  await expect(receiptPath + '/inspect', a.cookie, 201, { ...command(), decision: 'PASS' });
  const refused = await expect(a.base + '/fleet/assign', a.cookie, 429, { kind: 'PUTAWAY',
    robotId: bodies[outcomes.findIndex((o) => o.status === 429)].robotId, inboundOrderId: inbound.id,
    targetLocationId: empty.id, reason: command().reason });
  assert.match((await refused.json()).message, /任务额度/);
  const independent = await prepare(b);
  await expect(b.base + '/simulation/start', b.cookie, 201, independent.task);
  for (const guest of [a, b]) assert.equal((await snapshot(guest, '/wms/reconcile')).consistent, true);
  assert.equal(leaked, 0);
  console.log(JSON.stringify({ secureCookies: 2, scopedHttpDenials: 4, scopedSocketDenials: 2, deepLinks: 2,
    websocketTransport: 'websocket', confirmedPoses: delivered, foreignEvents: leaked,
    quotaStatuses: outcomes.map((o) => o.status).sort(), repeatClaimSameId: true, otherWarehouseNewTask: 201,
    warehousesReconciled: 2, putawaySharesQuota: true, verifiedRunnerSplit: probeSplit }));
} finally {
  first.disconnect();
  second.disconnect();
}
