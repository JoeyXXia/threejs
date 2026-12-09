const { PrismaClient } = require('@prisma/client');
const { randomBytes, scryptSync } = require('node:crypto');
const { seedInventory } = require('./seed-inventory.cjs');

async function seedGuests(databaseUrl, passwords) {
  if (!databaseUrl || passwords.length !== 2 || passwords.some((p) => typeof p !== 'string' || p.length < 24 || p.length > 256)
    || passwords[0] === passwords[1]) throw new Error('Two distinct guest credentials are required');
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  try {
    await db.$transaction(async (tx) => {
      for (const [i, name] of ['A', 'B'].entries()) {
        const spaceId = `47000000-0000-4000-8000-00000000000${i + 1}`;
        const warehouseId = `47100000-0000-4000-8000-00000000000${i + 1}`;
        await tx.space.upsert({ where: { id: spaceId }, update: {}, create: { id: spaceId, name: `Guest ${name}` } });
        await tx.warehouse.upsert({ where: { id: warehouseId }, update: {}, create: { id: warehouseId, spaceId, name: `访客仓 ${name}` } });
        const email = `guest-${name.toLowerCase()}@demo.local`;
        const salt = randomBytes(16).toString('hex');
        const passwordHash = `scrypt:${salt}:${scryptSync(passwords[i], salt, 64).toString('hex')}`;
        const user = await tx.user.upsert({ where: { email }, update: {}, create: { email, passwordHash } });
        const grant = { userId: user.id, spaceId, warehouseId };
        await tx.warehouseAccess.upsert({ where: { userId_spaceId_warehouseId: grant }, update: {}, create: { ...grant, role: 'OPERATOR' } });
        const access = await tx.warehouseAccess.findMany({ where: { OR: [{ userId: user.id }, { warehouseId }] } });
        if (access.length !== 1 || access[0].role !== 'OPERATOR') throw new Error('Guest grant isolation check failed');
        await seedInventory(tx, spaceId, warehouseId);
      }
    }, { timeout: 20000 });
  } finally { await db.$disconnect(); }
}

module.exports = { seedGuests };
if (require.main === module) {
  seedGuests(process.env.DATABASE_URL, [process.env.DEMO_GUEST_A_PASSWORD, process.env.DEMO_GUEST_B_PASSWORD])
    .then(() => console.log('Two independent guest warehouses are ready'))
    .catch(() => { console.error('Guest seed failed; verify configuration and warehouse grants'); process.exitCode = 1; });
}
