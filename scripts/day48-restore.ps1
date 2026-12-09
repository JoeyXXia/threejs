param([Parameter(Mandatory = $true)][string] $EnvFile)

# Run from repository root. Deliberately limited to the dedicated synthetic QA
# project; not a general production restore or cleanup utility.
$ErrorActionPreference = 'Stop'
$dc = @('--env-file', (Resolve-Path -LiteralPath $EnvFile).Path, '-f', 'infra/demo.compose.yaml', '-p', 'warehouse-day48-restore')
$source = 'warehouse_demo'
$target = 'warehouse_day48_restore'
$archive = '/tmp/warehouse-day48-qa.dump'
$created = $false
function Compose {
  & docker compose @dc @args
  if ($LASTEXITCODE -ne 0) { throw "Day48 Compose command failed: $($args[0])" }
}
function Query([string] $db, [string] $sql) {
  $sql | & docker compose @dc exec -T postgres psql -X -qAt -U warehouse -d $db -v ON_ERROR_STOP=1
  if ($LASTEXITCODE -ne 0) { throw "Day48 SQL check failed in $db" }
}

$tables = @('Space', 'Warehouse', 'WarehouseAccess', 'LayoutVersion', 'LayoutLocation', 'WarehouseRuntime',
  'TransportTask', 'PutawayTask', 'FleetClaim', 'WarehouseEvent', 'WarehouseReplayFrame', 'InventoryBalance',
  'InventoryMovement', 'OutboundOrder', 'DispatchReportJob')
# Names come only from the static list above. Hash the sorted canonical jsonb
# row text, not physical storage order. This fixture is deliberately small.
$parts = foreach ($table in $tables) {
  "SELECT '$table', count(*), md5(coalesce(string_agg(to_jsonb(t)::text, chr(10) ORDER BY to_jsonb(t)::text COLLATE `"C`"), '')) FROM `"$table`" t"
}
$digest = ($parts -join ' UNION ALL ') + ' ORDER BY 1;'
$probe = @'
const assert = require('node:assert/strict');
const { PrismaClient, reconcileWarehouse } = require('./packages/database');
const db = new PrismaClient();
(async () => {
  const warehouses = await db.warehouse.findMany({ select: { id: true, spaceId: true } });
  assert.equal(warehouses.length, 2);
  for (const { id: warehouseId, spaceId } of warehouses) {
    assert.equal((await db.$transaction((tx) => reconcileWarehouse(tx, { warehouseId, spaceId }),
      { isolationLevel: 'RepeatableRead' })).consistent, true);
  }
  console.log(JSON.stringify({ restoredWarehousesReconciled: warehouses.length }));
})().finally(() => db.$disconnect()).catch(() => { console.error('Restored warehouse reconciliation failed'); process.exitCode = 1; });
'@

try {
  Compose stop web api simulator worker
  $before = @(Query $source $digest)
  if ($before.Count -ne $tables.Count -or !($before -match '^WarehouseReplayFrame\|[1-9]') -or !($before -match '^WarehouseRuntime\|[1-9]')) {
    throw 'Expected seeded QA source with committed checkpoints and replay'
  }
  Compose exec -T postgres pg_dump -U warehouse --no-owner --no-privileges --format=custom --file=$archive $source
  Compose exec -T postgres sha256sum $archive
  Compose exec -T postgres createdb -U warehouse $target
  $created = $true
  Compose exec -T postgres pg_restore -U warehouse --no-owner --no-privileges --exit-on-error --single-transaction --dbname=$target $archive
  $restored = @(Query $target $digest)
  if (Compare-Object $before $restored) { throw 'The restored data differs from the source digest' }
  $before
  $probe | & docker compose @dc run -T --rm --no-deps init sh -c 'export DATABASE_URL="${DATABASE_URL%/*}/warehouse_day48_restore"; node'
  if ($LASTEXITCODE -ne 0) { throw 'Restored ledger reconciliation failed' }
  Compose exec -T postgres dropdb -U warehouse $target
  $created = $false
  if (Compare-Object $before @(Query $source $digest)) { throw 'Source data changed after deleting the restored test database' }
  "Restore verified: $($tables.Count) table digests matched; original stayed unchanged"
} finally {
  if ($created) { Compose exec -T postgres dropdb -U warehouse $target }
}
