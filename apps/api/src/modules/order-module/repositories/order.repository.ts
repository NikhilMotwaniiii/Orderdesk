import { inject, injectable } from 'inversify';
import { PrismaClient, type Prisma } from '@prisma/client';
import { BaseRepository, type Tx } from '../../common-module/base';
import { CommonTypes } from '../../common-module/types';
import { AppError } from '../../common-module/errors';
import type { ListOrdersPayload } from '../payloads/order.payloads';
export const orderSelect = {
  id: true,
  orderReference: true,
  status: true,
  originalTotalAmountInMinorUnits: true,
  totalAmountInMinorUnits: true,
  currency: true,
  version: true,
  createdAtUtc: true,
  modifiedAtUtc: true,
  statusChangedAtUtc: true,
  customerNameSnapshot: true,
  customerMobileSnapshot: true,
  items: { select: { quantity: true } },
} satisfies Prisma.orderSelect;
export const detailSelect = {
  ...orderSelect,
  cancellationReason: true,
  deliveryAddressSnapshot: true,
  items: {
    select: {
      id: true,
      productId: true,
      productNameSnapshot: true,
      productSkuSnapshot: true,
      unitPriceInMinorUnits: true,
      originalQuantity: true,
      quantity: true,
      lineTotalInMinorUnits: true,
    },
  },
  history: {
    select: { id: true, previousStatus: true, newStatus: true, reason: true, createdAtUtc: true },
    orderBy: [{ createdAtUtc: 'asc' }, { id: 'asc' }],
  },
  modifications: {
    select: {
      id: true,
      previousVersion: true,
      resultingVersion: true,
      reason: true,
      previousTotalInMinorUnits: true,
      resultingTotalInMinorUnits: true,
      createdAtUtc: true,
      items: {
        select: {
          productId: true,
          previousQuantity: true,
          resultingQuantity: true,
          restoredQuantity: true,
        },
      },
    },
    orderBy: { resultingVersion: 'asc' },
  },
  evidence: {
    where: { orderStatusHistoryId: { not: null } },
    select: {
      id: true,
      evidenceType: true,
      orderVersion: true,
      orderStatusHistoryId: true,
      createdAtUtc: true,
    },
    orderBy: { createdAtUtc: 'asc' },
  },
} satisfies Prisma.orderSelect;
export type SummaryRecord = Prisma.orderGetPayload<{ select: typeof orderSelect }>;
@injectable()
export class OrderRepository extends BaseRepository {
  constructor(@inject(CommonTypes.prisma) prisma: PrismaClient) {
    super(prisma);
  }
  async lock(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM "order" WHERE id=${id}::uuid FOR UPDATE`;
    const order = await tx.order.findUnique({
      where: { id },
      include: { items: { orderBy: { productId: 'asc' } } },
    });
    if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    return order;
  }
  find(id: string) {
    return this.prisma.order.findUnique({ where: { id }, select: detailSelect });
  }
  async list(p: ListOrdersPayload) {
    if (p.from && p.to && new Date(p.from).getTime() >= new Date(p.to).getTime())
      throw new AppError(400, 'VALIDATION_ERROR', 'Start must be before end.');
    const where: Prisma.orderWhereInput = {
      ...(p.search
        ? { orderReference: { contains: p.search.trim().toUpperCase(), mode: 'insensitive' } }
        : {}),
      ...(p.status ? { status: p.status } : {}),
      ...(p.from || p.to
        ? {
            [p.dateField]: {
              ...(p.from ? { gte: new Date(p.from) } : {}),
              ...(p.to ? { lt: new Date(p.to) } : {}),
            },
          }
        : {}),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        select: orderSelect,
        orderBy: [{ [p.sort]: p.direction }, { id: 'asc' }],
        skip: (p.page - 1) * p.pageSize,
        take: p.pageSize,
      }),
      this.prisma.order.count({ where }),
    ]);
    return { data, total, page: p.page, pageSize: p.pageSize };
  }
  counts() {
    return this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } });
  }
}
