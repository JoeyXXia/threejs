const { PrismaClient } = require('@prisma/client');
const { performance } = require('node:perf_hooks');
const { ids } = require('./seed.cjs');
const { reconcileWarehouse } = require('./reconcile.cjs');

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const demoScope = ({ spaceId, warehouseId }) =>
  (spaceId === ids.spaceA && warehouseId === ids.warehouseA) || (spaceId === ids.spaceB && warehouseId === ids.warehouseB);

async function diagnostics(tx, scope, taskId) {
  const started = performance.now();
  await tx.warehouse.findUniqueOrThrow({ where: { spaceId_id: { spaceId: scope.spaceId, id: scope.warehouseId } }, select: { id: true } });
  const reconciliation = await reconcileWarehouse(tx, scope);
  const dispatchBacklog = await tx.dispatchReportJob.groupBy({
    by: ['generation', 'lastFailedGeneration'], _count: { _all: true },
    where: { warehouseId: scope.warehouseId, completedAt: null },
  });
  const dispatchJobs = { pending: 0, failed: 0 };
  for (const row of dispatchBacklog)
    dispatchJobs[row.lastFailedGeneration === row.generation ? 'failed' : 'pending'] += row._count._all;
  const sample = await tx.warehouseEvent.findMany({ where: { ...scope, kind: { in: ['FLEET_TICK', 'FLEET_NAVIGATION_CHANGED'] } },
    orderBy: { seq: 'desc' }, take: 240, select: { seq: true, createdAt: true, kind: true, tick: true, payload: true } });
  const waits = {}, tickLags = [];
  let previous, replannedRobots = 0, unmeasuredNavigationChanges = 0;
  for (const event of sample.reverse()) {
    if (event.kind === 'FLEET_NAVIGATION_CHANGED') {
      if (Number.isSafeInteger(event.payload?.replannedRobots)) replannedRobots += event.payload.replannedRobots;
      else unmeasuredNavigationChanges++;
      continue;
    }
    if (previous?.tick + 1 === event.tick && Number.isFinite(event.payload?.tickMs))
      tickLags.push(Math.max(0, event.createdAt - previous.createdAt - event.payload.tickMs));
    previous = event;
    for (const robot of event.payload?.robots ?? []) {
      const reason = robot.waitReason;
      if (['OCCUPIED','EDGE_SWAP','TARGET_CONFLICT','RESOURCE_BUSY','ROUTE_BLOCKED','DEVICE_FAULT','ENERGY_LOW'].includes(reason))
        waits[reason] = (waits[reason] ?? 0) + 1;
    }
  }
  const trace = taskId ? await traceTask(tx, scope, taskId) : null;
  return { ...scope, reconciliation, dispatchJobs, trace, sampleEvents: sample.length,
    fleetTickSpacingLagMs: { samples: tickLags.length, max: tickLags.length ? Math.max(...tickLags) : null },
    waits, replannedRobots, unmeasuredNavigationChanges, dbMs: Math.round(performance.now() - started) };
}

async function traceTask(tx, scope, taskId) {
  const claim = await tx.fleetClaim.findFirst({ where: { ...scope, OR: [{ id: taskId }, { taskId }] },
    select: { id: true, taskId: true, robotId: true } });
  const ledgerTaskId = claim?.taskId ?? taskId;
  const audit = await tx.auditLog.findMany({ where: { ...scope, correlationId: ledgerTaskId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 101, select: { action: true, requestId: true } });
  const events = await tx.$queryRaw`
    SELECT seq,tick,epoch,kind,payload->>'requestId' AS "requestId"
    FROM "WarehouseEvent" WHERE "spaceId"=${scope.spaceId}::uuid AND "warehouseId"=${scope.warehouseId}::uuid
      AND (payload->>'correlationId'=${ledgerTaskId} OR payload->>'taskId'=${ledgerTaskId}
        OR (${claim?.id ?? ''} <> '' AND (payload->>'taskId'=${claim?.id ?? ''}
          OR EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(payload->'robots')='array'
            THEN payload->'robots' ELSE '[]'::jsonb END) AS r WHERE r->>'taskId'=${claim?.id ?? ''}))))
    ORDER BY seq LIMIT 101`;
  return { ledgerTaskId, claim, audit: audit.slice(0, 100), events: events.slice(0, 100),
    truncated: audit.length > 100 || events.length > 100 };
}

async function retainReplay(tx, scope, anchorSeq, apply) {
  if (!demoScope(scope) || !Number.isInteger(anchorSeq) || anchorSeq < 1 || anchorSeq > 2147483647)
    throw new Error('Retention requires an exact seeded demo warehouse and a valid anchor seq');
  const { spaceId, warehouseId } = scope;
  // Same lock order as the authoritative runner. Hold it until floor and frame cleanup commit together.
  if (apply) await tx.$queryRaw`SELECT id FROM "Warehouse" WHERE id=${warehouseId}::uuid AND "spaceId"=${spaceId}::uuid FOR UPDATE`;
  const runtime = await tx.warehouseRuntime.findUniqueOrThrow({ where: { spaceId_warehouseId: scope },
    select: { replayFloorSeq: true, seq: true } });
  if (runtime.replayFloorSeq && anchorSeq < runtime.replayFloorSeq) throw new Error('Replay floor cannot move backwards');
  const anchor = await tx.warehouseReplayFrame.findFirst({ where: { ...scope, seq: anchorSeq, anchor: true }, include: { event: true } });
  if (!anchor?.state?.definition || anchor.tick !== anchor.event.tick || !['SIM_TICK','FLEET_TICK'].includes(anchor.event.kind))
    throw new Error('No usable replay anchor');
  const [segment] = await tx.$queryRaw`
    SELECT count(*)::int AS count,
      count(*) FILTER (WHERE
        (e.kind IN ('SIM_TICK','FLEET_TICK') AND (f.seq IS NULL OR f.tick<>e.tick))
        OR (e.kind NOT IN ('SIM_TICK','FLEET_TICK') AND f.seq IS NOT NULL))::int AS bad
    FROM "WarehouseEvent" e LEFT JOIN "WarehouseReplayFrame" f USING ("warehouseId","spaceId",seq)
    WHERE e."warehouseId"=${warehouseId}::uuid AND e."spaceId"=${spaceId}::uuid AND e.seq>=${anchorSeq} AND e.seq<=${runtime.seq}`;
  if (segment.bad || segment.count !== runtime.seq - anchorSeq + 1) throw new Error('Retained segment is incomplete');
  const where = { ...scope, seq: { lt: anchorSeq } };
  if (apply) await tx.warehouseRuntime.update({ where: { warehouseId }, data: { replayFloorSeq: anchorSeq } });
  const oldFrames = apply ? (await tx.warehouseReplayFrame.deleteMany({ where })).count : await tx.warehouseReplayFrame.count({ where });
  return { ...scope, applied: apply, anchorSeq, through: runtime.seq, earliest: anchor.capturedAt.toISOString(), oldFrames };
}

module.exports = { diagnostics, retainReplay };
if (require.main === module) {
  void (async () => {
    const [mode, space, warehouse, arg, confirm, ...rest] = process.argv.slice(2);
    const scope = { spaceId: space?.toLowerCase(), warehouseId: warehouse?.toLowerCase() };
    if (!uuid.test(scope.spaceId) || !uuid.test(scope.warehouseId) || rest.length) throw new Error();
    const ops = mode === 'inspect' && !confirm && (!arg || uuid.test(arg));
    const retention = mode === 'retain' && /^\d{1,10}$/.test(arg) && (!confirm || confirm === '--apply');
    if (!ops && !retention) throw new Error();
    if (retention && (process.env.WAREHOUSE_DEMO_RETENTION !== '1'
      || !['127.0.0.1','localhost','[::1]'].includes(new URL(process.env.DATABASE_URL).hostname))) throw new Error();
    const db = new PrismaClient();
    try {
      const result = await db.$transaction((tx) => ops ? diagnostics(tx, scope, arg?.toLowerCase()) : retainReplay(tx, scope, Number(arg), !!confirm),
        { isolationLevel: confirm ? 'ReadCommitted' : 'RepeatableRead', timeout: 15000 });
      console.log(JSON.stringify(result, null, 2));
      if (result.reconciliation && !result.reconciliation.consistent) {
        console.error('WAREHOUSE_RECONCILIATION_MISMATCH');
        process.exitCode = 1;
      }
    } finally { await db.$disconnect(); }
  })().catch(() => { console.error('Warehouse diagnostics/retention failed; check scope, demo opt-in, anchor/segment and database readiness.'); process.exitCode = 1; });
}
