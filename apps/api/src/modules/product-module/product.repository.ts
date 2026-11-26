import { inject, injectable } from 'inversify';
import { PrismaClient, type Prisma } from '@prisma/client';
import { BaseRepository } from '../common-module/base';
import { CommonTypes } from '../common-module/types';
export const productSelect = {
  id: true,
  sku: true,
  name: true,
  description: true,
  category: true,
  priceInMinorUnits: true,
  availableStock: true,
} satisfies Prisma.productSelect;
@injectable()
export class ProductRepository extends BaseRepository {
  constructor(@inject(CommonTypes.prisma) prisma: PrismaClient) {
    super(prisma);
  }
  list(search = '', category?: string, stock?: string) {
    return this.prisma.product.findMany({
      where: {
        isActive: true,
        ...(category ? { category } : {}),
        ...(stock === 'low'
          ? { availableStock: { lte: 5 } }
          : stock === 'out'
            ? { availableStock: 0 }
            : {}),
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { sku: { contains: search, mode: 'insensitive' } },
        ],
      },
      select: productSelect,
      orderBy: { name: 'asc' },
      take: 200,
    });
  }
  find(id: string) {
    return this.prisma.product.findFirst({ where: { id, isActive: true }, select: productSelect });
  }
  movements(id: string, page: number) {
    return this.prisma.inventoryMovement.findMany({
      where: { productId: id },
      select: {
        id: true,
        productId: true,
        orderId: true,
        movementType: true,
        quantityDelta: true,
        balanceBefore: true,
        balanceAfter: true,
        createdAtUtc: true,
        order: { select: { orderReference: true } },
      },
      orderBy: [{ createdAtUtc: 'desc' }, { id: 'asc' }],
      take: 50,
      skip: (page - 1) * 50,
    });
  }
}
