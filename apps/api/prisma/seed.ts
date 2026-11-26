import 'reflect-metadata';
import { PrismaClient } from '@prisma/client';
import { createClient } from 'redis';
import { seedCatalogue } from './catalogue';
import { parseConfig } from '../src/config/config';
import { createContainer } from '../src/container/container';
import { OrderTypes } from '../src/modules/common-module/types';
import type { PlacementInterface } from '../src/modules/order-module/services/order-placement.service';
import type { FulfilmentInterface } from '../src/modules/order-module/services/order-fulfilment.service';
import { logger } from '../src/modules/common-module/logger';
async function main() {
  const prisma = new PrismaClient();
  try {
    await seedCatalogue(prisma);
    if (process.argv.includes('--demo')) {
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
      const c = createContainer(prisma, createClient({ url: config.REDIS_URL }), config);
      const place = c.get<PlacementInterface>(OrderTypes.placement);
      const fulfil = c.get<FulfilmentInterface>(OrderTypes.fulfilment);
      const fixtures = [
        { p: 2, q: 1, status: 'PACKED' },
        { p: 4, q: 2, status: 'SHIPPED' },
        { p: 6, q: 3, status: 'PLACED' },
        { p: 8, q: 1, status: 'PLACED' },
        { p: 10, q: 2, status: 'PACKED' },
        { p: 12, q: 2, status: 'CANCELLED' },
        { p: 2, q: 2, status: 'PLACED' },
        { p: 7, q: 1, status: 'SHIPPED' },
      ] as const;
      for (const [i, f] of fixtures.entries()) {
        const r = await place.create(
          {
            items: [
              {
                productId: `10000000-0000-4000-8000-${String(f.p).padStart(12, '0')}`,
                quantity: f.q,
              },
            ],
          },
          `demo-order-${i}`,
        );
        // Never advance an operator-modified fixture on a repeated seed.
        const current = await prisma.order.findUniqueOrThrow({ where: { id: r.id } });
        if (current.version !== 1) continue;
        if (f.status === 'CANCELLED')
          await fulfil.cancel(
            r.id,
            { expectedVersion: 1, reason: 'Synthetic customer changed their mind' },
            `demo-cancel-${i}`,
          );
        else if (f.status !== 'PLACED') {
          const packed = await fulfil.status(
            r.id,
            { expectedVersion: 1, status: 'PACKED' },
            `demo-pack-${i}`,
          );
          if (f.status === 'SHIPPED')
            await fulfil.status(
              r.id,
              { expectedVersion: packed.version, status: 'SHIPPED' },
              `demo-ship-${i}`,
            );
        }
      }
    }
    logger.info('Seed complete; existing products and stock preserved');
  } finally {
    await prisma.$disconnect();
  }
}
void main().catch(() => {
  logger.error('Seed failed');
  process.exitCode = 1;
});
