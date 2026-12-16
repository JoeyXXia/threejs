import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPostgres } from '../../scripts/portable-postgres.mjs';

const db = await createPostgres({
  databaseDir: mkdtempSync(join(tmpdir(), 'warehouse-day54-')),
  user: 'warehouse', password: randomBytes(24).toString('hex'), port: 15754,
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
});
const queries = ['on-hand.sql', 'reserved.sql'].map((name) => readFileSync(new URL(name, import.meta.url), 'utf8'));
let client;
try {
  await db.initialise();
  await db.start();
  client = db.getPgClient();
  await client.connect();
  const version = (await client.query('SHOW server_version')).rows[0].server_version;
  await client.query(`
    CREATE TEMP TABLE movement(warehouse text, source text, destination text, qty int);
    CREATE TEMP TABLE allocation(warehouse text, source text, transit text, staging text,
                                 qty int, status text, phase text);
    CREATE TEMP TABLE balance(warehouse text, stock_key text, on_hand int, reserved int,
                              PRIMARY KEY(warehouse, stock_key));
    INSERT INTO movement VALUES
      ('A',NULL,'QC/S1/B1/HOLD',4),
      ('A','QC/S1/B1/HOLD','QC/S1/B1/RELEASED',4),
      ('A','QC/S1/B1/RELEASED','TRANSIT/S1/B1/RELEASED',4),
      ('B',NULL,'TRANSIT/S1/B1/RELEASED',2),
      ('A',NULL,'STAGE/S2/B2/RELEASED',3),
      ('A','STAGE/S2/B2/RELEASED',NULL,1);
    INSERT INTO allocation VALUES
      ('A','QC/S1/B1/RELEASED','TRANSIT/S1/B1/RELEASED',NULL,4,'ALLOCATED','IN_TRANSIT'),
      ('A','STORE/S2/B2/RELEASED',NULL,'STAGE/S2/B2/RELEASED',2,'ALLOCATED','STAGED'),
      ('A','VOID/S1/B1/RELEASED',NULL,NULL,9,'ALLOCATED','CANCELLED'),
      ('A','VOID/S1/B1/RELEASED',NULL,NULL,9,'DISPATCHED','STAGED');
    INSERT INTO balance VALUES
      ('A','TRANSIT/S1/B1/RELEASED',4,4), ('B','TRANSIT/S1/B1/RELEASED',2,0),
      ('A','STAGE/S2/B2/RELEASED',2,2);
  `);
  const audit = async () => {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    try {
      const a = await client.query(queries[0]), b = await client.query(queries[1]);
      return [a.rows, b.rows];
    } finally { await client.query('ROLLBACK'); }
  };
  assert.deepEqual(await audit(), [[], []]);
  await client.query(`
    DELETE FROM balance WHERE warehouse='A' AND stock_key='TRANSIT/S1/B1/RELEASED';
    INSERT INTO balance VALUES ('A','QC/S1/B1/RELEASED',4,4);
    UPDATE balance SET reserved=1 WHERE warehouse='A' AND stock_key='STAGE/S2/B2/RELEASED';
  `);
  const [physical, reserved] = await audit();
  assert.deepEqual(physical, [
    { warehouse: 'A', stock_key: 'QC/S1/B1/RELEASED', actual: 4, expected: 0 },
    { warehouse: 'A', stock_key: 'TRANSIT/S1/B1/RELEASED', actual: 0, expected: 4 },
  ]);
  assert.deepEqual(reserved, [
    { warehouse: 'A', stock_key: 'QC/S1/B1/RELEASED', actual: 4, expected: 0 },
    { warehouse: 'A', stock_key: 'STAGE/S2/B2/RELEASED', actual: 1, expected: 2 },
    { warehouse: 'A', stock_key: 'TRANSIT/S1/B1/RELEASED', actual: 0, expected: 4 },
  ]);
  console.log(JSON.stringify({ version, cleanDifferences: [0, 0], dirtyDifferences: [physical.length, reserved.length], warehouseBFalsePositives: 0 }));
} finally {
  try { if (client) await client.end(); }
  finally { await db.stop(); }
}
