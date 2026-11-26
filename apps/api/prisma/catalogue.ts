import { PrismaClient } from '@prisma/client';
export const catalogue = [
  [
    'Wireless Mouse',
    'WM-001',
    899,
    5,
    'Peripherals',
    'Quiet clicks, precise tracking and a comfortable everyday grip.',
  ],
  [
    'Mechanical Keyboard',
    'MK-002',
    2499,
    35,
    'Peripherals',
    'Tactile switches, a compact layout and durable keycaps.',
  ],
  [
    'USB-C Hub',
    'UH-003',
    1499,
    3,
    'Connectivity',
    'One compact hub for all the connections your laptop needs.',
  ],
  [
    'Laptop Stand',
    'LS-004',
    1299,
    18,
    'Workspace',
    'An adjustable aluminium stand for a more comfortable desk.',
  ],
  [
    'Wireless Headphones',
    'WH-005',
    1999,
    0,
    'Audio',
    'Over-ear comfort and clear sound, without the cables.',
  ],
  [
    'USB-C Cable',
    'UC-006',
    499,
    75,
    'Connectivity',
    'A durable braided cable for charging and data transfer.',
  ],
  [
    'Webcam',
    'WC-007',
    2999,
    12,
    'Peripherals',
    'Sharp video and a built-in microphone for everyday calls.',
  ],
  [
    'Portable SSD',
    'SS-008',
    5999,
    8,
    'Storage',
    'Fast, compact storage for your files on the move.',
  ],
  [
    'Monitor Arm',
    'MA-009',
    3499,
    4,
    'Workspace',
    'A flexible monitor mount that frees up desk space.',
  ],
  [
    'Power Bank',
    'PB-010',
    1799,
    24,
    'Connectivity',
    'Reliable power for long days away from your desk.',
  ],
  [
    'Bluetooth Speaker',
    'BS-011',
    2199,
    0,
    'Audio',
    'Room-filling sound in a small, portable speaker.',
  ],
  [
    'Desk Mat',
    'DM-012',
    699,
    45,
    'Workspace',
    'A generous, smooth surface that brings your desk together.',
  ],
] as const;
export async function seedCatalogue(prisma: PrismaClient) {
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(310071)`;
      for (const [index, p] of catalogue.entries()) {
        const existing = await tx.product.findUnique({
          where: { sku: p[1] },
          select: { id: true },
        });
        if (existing) continue;
        const id = `10000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
        await tx.product.create({
          data: {
            id,
            name: p[0],
            sku: p[1],
            priceInMinorUnits: p[2] * 100,
            availableStock: p[3],
            category: p[4],
            description: p[5],
          },
        });
        await tx.inventoryMovement.create({
          data: {
            productId: id,
            operationId: id,
            movementType: 'INITIAL_STOCK',
            quantityDelta: p[3],
            balanceBefore: 0,
            balanceAfter: p[3],
          },
        });
      }
    },
    { timeout: 15000 },
  );
}
