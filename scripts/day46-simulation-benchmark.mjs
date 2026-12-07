import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir, cpus, platform, release } from 'node:os';
import { performance } from 'node:perf_hooks';
import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createPostgres } from './portable-postgres.mjs';
import database from '../packages/database/index.cjs';
import seeds from '../packages/database/seed.cjs';
import fixture from '../packages/database/seed-inventory.cjs';
import fleetModule from '../apps/api/dist/simulation/fleet.service.js';
import singleModule from '../apps/api/dist/simulation/simulation.service.js';
import transportModule from '../apps/api/dist/transport/transport.service.js';
import outboundModule from '../apps/api/dist/outbound/outbound.service.js';
import telemetry from '../apps/api/dist/realtime/telemetry.js';

const port = 15462, name = 'warehouse_twin_day_forty_six', password = randomBytes(24).toString('hex');
const url = `postgresql://warehouse:${password}@127.0.0.1:${port}/${name}`;
const pg = await createPostgres({ databaseDir: mkdtempSync(join(tmpdir(), 'warehouse-day46-')), user: 'warehouse',
  password, port, persistent: true, onLog: () => {}, onError: () => {},
  authMethod: 'scram-sha-256', initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'listen_addresses=127.0.0.1'] });
const round = (number) => +number.toFixed(2);
function p95(numbers) {
  return numbers.length ? round([...numbers].sort((a, b) => a - b)[Math.ceil(numbers.length * .95) - 1]) : null;
}
const command = () => ({ key: randomUUID(), reason: 'Day46 isolated benchmark' });
let db, started = false;
const results = [];
try {
  await pg.initialise(); await pg.start(); started = true; await pg.createDatabase(name);
  const setup = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    cwd: new URL('../packages/database/', import.meta.url), env: { ...process.env, DATABASE_URL: url }, stdio: 'inherit', windowsHide: true,
  });
  if (setup.status !== 0) throw new Error('Isolated migration failed');
  await seeds.seed(url, randomBytes(16).toString('hex'));
  db = new database.PrismaClient({ datasourceUrl: url });
  const actorId = (await db.user.findUniqueOrThrow({ where: { email: 'admin@demo.local' } })).id;
  const outbound = new outboundModule.OutboundService(db);
  const transport = new transportModule.TransportService(db);
  const fleet = new fleetModule.FleetService(db, transport), single = new singleModule.SimulationService(db, transport);
  const [version] = await db.$queryRaw`SELECT version()`;
  for (const count of [1, 5, 10]) {
    const participants = [];
    for (let w = 0; w < Math.ceil(count / 5); w++) {
      const scope = { warehouseId: randomUUID(), spaceId: seeds.ids.spaceA, actorId };
      const { warehouseId, spaceId } = scope;
      await db.$transaction(async (tx) => {
        await tx.warehouse.create({ data: { id: warehouseId, spaceId, name: 'Day46 benchmark ' + count + '-' + w } });
        await fixture.seedInventory(tx, spaceId, warehouseId);
        await tx.warehouseAccess.create({ data: { warehouseId, spaceId, userId: actorId, role: 'ADMIN' } });
      });
      const batch = await db.batch.findFirstOrThrow({ where: { warehouseId, sku: { code: 'SKU-A' } } });
      const staging = await db.location.findFirstOrThrow({ where: { warehouseId, kind: 'OUTBOUND' } });
      const simulate = count === 1 ? single : fleet;
      if (count !== 1) await fleet.initialize(scope, { count: 5, reason: 'Day46 benchmark' });
      for (let i = 1; i <= (count === 1 ? 1 : 5); i++) {
        const order = await outbound.create(scope, { ...command(), skuId: batch.skuId, batchId: batch.id, quantity: 1 });
        const allocated = await outbound.allocate(scope, order.id, command());
        const input = { allocationId: allocated.allocations[0].id, stagingLocationId: staging.id, reason: 'Day46 benchmark' };
        if (count === 1) await single.start(scope, input);
        else await fleet.assign(scope, { ...input, robotId: 'robot-' + i });
      }
      participants.push({ scope, simulate, samples: [] });
    }
    const sweep = async (record) => {
      for (const p of participants) {
        const start = performance.now(), proposal = await p.simulate.prepare(p.scope.warehouseId);
        if (!proposal) continue;
        await p.simulate.commit(proposal);
        if (record) p.samples.push(performance.now() - start);
      }
    };
    const paced = async (milliseconds, record) => {
      const start = performance.now(), elapsed = () => performance.now() - start;
      const durations = [];
      while (elapsed() < milliseconds) {
        const before = performance.now();
        await sweep(record);
        const used = performance.now() - before;
        durations.push(used);
        await delay(Math.max(0, Math.min(milliseconds - elapsed(), 250 - used)));
      }
      return { elapsedMs: round(elapsed()), sweeps: durations.length, sweepP95Ms: p95(durations), overBudgetSweeps: durations.filter((ms) => ms > 250).length };
    };
    await paced(5000, false);
    for (const p of participants) {
      const runtime = await db.warehouseRuntime.findUniqueOrThrow({ where: { warehouseId: p.scope.warehouseId } });
      p.afterSeq = runtime.seq;
    }
    const window = await paced(60000, true);
    const warehouses = [];
    for (const p of participants) {
      const { warehouseId, spaceId } = p.scope;
      const rows = await db.warehouseEvent.findMany({ where: { warehouseId, seq: { gt: p.afterSeq } }, orderBy: { seq: 'asc' },
        select: { seq: true, tick: true, epoch: true, version: true, kind: true, createdAt: true, payload: true } });
      const ticks = rows.filter((row) => row.kind === (count === 1 ? 'SIM_TICK' : 'FLEET_TICK'));
      assert.equal(ticks.length, p.samples.length);
      assert.ok(ticks.length > 0, 'No durable ticks in sample window');
      // Encode using the same payload projector as the gateway, one tick per
      // envelope. Excludes transport framing, compression, and physical wire traffic.
      const sizes = ticks.map(({ createdAt, ...e }) => Buffer.byteLength(JSON.stringify({ spaceId, warehouseId,
        ...telemetry.projectTelemetry([{ ...e, createdAt: createdAt.toISOString() }]) })));
      const tasks = await db.transportTask.findMany({ where: { warehouseId }, select: { phase: true } });
      assert.equal(tasks.length, count === 1 ? 1 : 5);
      const audit = await db.$transaction((tx) => database.reconcileWarehouse(tx, { spaceId, warehouseId }), { isolationLevel: 'RepeatableRead' });
      assert.ok(audit.consistent, 'Post-sample PostgreSQL reconciliation failed');
      warehouses.push({ durableTicks: ticks.length, tickP95Ms: p95(p.samples), jsonP95Bytes: p95(sizes),
        jsonTotalBytes: sizes.reduce((a, b) => a + b, 0), staged: tasks.filter((t) => t.phase === 'STAGED').length,
        inTransit: tasks.filter((t) => t.phase === 'IN_TRANSIT').length, ready: tasks.filter((t) => t.phase === 'READY').length, reconciled: true });
    }
    const summary = { count, window, warehouses };
    results.push(summary);
    writeFileSync(new URL('../reports/day46-simulation.json', import.meta.url), JSON.stringify({
      capturedAt: new Date().toISOString(), cpu: cpus()[0]?.model, os: [platform(), release()], node: process.version,
      postgres: version.version, results,
    }, null, 2));
    console.log(JSON.stringify(summary));
  }
  await fleet.onModuleDestroy();
  await single.onModuleDestroy();
} finally {
  await db?.$disconnect();
  if (started) await pg.stop();
}
