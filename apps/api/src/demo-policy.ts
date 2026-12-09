import { HttpException } from '@nestjs/common';
import type { Prisma } from '@warehouse-twin/database';

export const runnerEnabled = () => process.env.WAREHOUSE_RUNNER_ENABLED !== 'false';

export function demoTaskLimit() {
  const raw = process.env.WAREHOUSE_DEMO_TASK_LIMIT;
  if (raw === undefined) return undefined;
  if (!/^(?:[1-9]|1[0-9]|20)$/.test(raw)) throw new Error('Invalid demo task limit');
  return Number(raw);
}

// Both kinds share a persistent lifetime budget in the isolated demo warehouse.
// Call only inside the same transaction, after acquiring the warehouse lock.
// An idempotent lookup is performed by the caller first; retry does not spend twice.
export async function enforceDemoTaskLimit(tx: Prisma.TransactionClient, scope: { spaceId: string; warehouseId: string }) {
  const limit = demoTaskLimit();
  if (limit === undefined) return;
  const where = { spaceId: scope.spaceId, warehouseId: scope.warehouseId };
  const used = await tx.transportTask.count({ where }) + await tx.putawayTask.count({ where });
  if (used >= limit) throw new HttpException({ message: '已达到演示仓任务额度' }, 429);
}
