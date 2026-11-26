import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { createClient } from 'redis';
import { parseConfig } from '../src/config/config';
import { createContainer } from '../src/container/container';
import { OrderTypes } from '../src/modules/common-module/types';
import type { PlacementInterface } from '../src/modules/order-module/services/order-placement.service';
import type { FulfilmentInterface } from '../src/modules/order-module/services/order-fulfilment.service';
import { logger } from '../src/modules/common-module/logger';
async function main() {
  const config = {
    ...parseConfig(process.env),
    capabilities: {
      ...parseConfig(process.env).capabilities,
      mobileVerification: false,
      deliveryDetails: false,
      partialCancellation: false,
      packingEvidence: false,
      deliveryEvidence: false,
      deliveredStatus: false,
    },
  };
  if (!config.LOAD_TEST_MODE || process.env.ALLOW_LOAD_FIXTURES !== 'orderdesk-synthetic-only')
    throw new Error(
      'Load fixtures require LOAD_TEST_MODE, an _load database and ALLOW_LOAD_FIXTURES=orderdesk-synthetic-only',
    );
  const count = Number(process.env.LOAD_ORDER_COUNT ?? 1000);
  if (!Number.isInteger(count) || count < 1 || count > 10000)
    throw new Error('LOAD_ORDER_COUNT must be 1–10000');
  const prisma = new PrismaClient();
  try {
    const products = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(310072)`;
        const ids: string[] = [];
        for (let i = 0; i < 12; i++) {
          const sku = `LOAD-${String(i + 1).padStart(3, '0')}`;
          let p = await tx.product.findUnique({ where: { sku } });
          if (!p) {
            p = await tx.product.create({
              data: {
                sku,
                name: `Synthetic load product ${i + 1}`,
                description: 'Dedicated load-test fixture. Not a retail product.',
                category: 'Load fixtures',
                priceInMinorUnits: 50000 + i * 1000,
                availableStock: 100000,
              },
            });
            await tx.inventoryMovement.create({
              data: {
                productId: p.id,
                operationId: randomUUID(),
                movementType: 'INITIAL_STOCK',
                quantityDelta: 100000,
                balanceBefore: 0,
                balanceAfter: 100000,
              },
            });
          }
          ids.push(p.id);
        }
        return ids;
      },
      { timeout: 15000 },
    );
    const c = createContainer(prisma, createClient({ url: config.REDIS_URL }), config);
    const placement = c.get<PlacementInterface>(OrderTypes.placement),
      fulfilment = c.get<FulfilmentInterface>(OrderTypes.fulfilment);
    for (let i = 0; i < count; i++) {
      const r = await placement.create(
        { items: [{ productId: products[i % products.length]!, quantity: 1 }] },
        `load-fixture-${i}`,
      );
      const current = await prisma.order.findUniqueOrThrow({
        where: { id: r.id },
        select: { version: true },
      });
      if (current.version !== 1 || i % 3 === 0) continue;
      const packed = await fulfilment.status(
        r.id,
        { expectedVersion: 1, status: 'PACKED' },
        `load-fixture-pack-${i}`,
      );
      if (i % 3 === 2)
        await fulfilment.status(
          r.id,
          { expectedVersion: packed.version, status: 'SHIPPED' },
          `load-fixture-ship-${i}`,
        );
    }
    logger.info({ count }, 'Synthetic load fixtures ready; existing stock preserved');
  } finally {
    await prisma.$disconnect();
  }
}
void main().catch((error) => {
  logger.error(
    { reason: error instanceof Error ? error.message : 'Unknown' },
    'Load fixture seed failed',
  );
  process.exitCode = 1;
});
