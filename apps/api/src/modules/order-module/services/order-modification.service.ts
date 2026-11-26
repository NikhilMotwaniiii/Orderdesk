import { randomUUID } from 'node:crypto';
import { inject, injectable } from 'inversify';
import { CommonTypes, InventoryTypes, OrderTypes } from '../../common-module/types';
import { TransactionManager } from '../../common-module/transaction';
import { AppError, requireFeature } from '../../common-module/errors';
import { context } from '../../common-module/context';
import { totalAmount, lineTotal } from '../../common-module/money';
import type { Config } from '../../../config/config';
import type { InventoryServiceInterface } from '../../inventory-module/inventory.service';
import { OrderRepository } from '../repositories/order.repository';
import { checkVersion, type FulfilmentInterface } from './order-fulfilment.service';
import { uniqueItems } from './order-placement.service';
import { MutationReceiptPayload, type ModifyOrderPayload } from '../payloads/order.payloads';
export interface ModificationInterface {
  modify(
    id: string,
    p: ModifyOrderPayload,
    key?: string,
  ): ReturnType<OrderModificationService['modify']>;
}
@injectable()
export class OrderModificationService implements ModificationInterface {
  constructor(
    @inject(CommonTypes.transaction) private readonly transactions: TransactionManager,
    @inject(OrderTypes.repository) private readonly repository: OrderRepository,
    @inject(InventoryTypes.service) private readonly inventory: InventoryServiceInterface,
    @inject(OrderTypes.fulfilment) private readonly fulfilment: FulfilmentInterface,
    @inject(CommonTypes.config) private readonly config: Config,
  ) {}
  modify(id: string, p: ModifyOrderPayload, key?: string) {
    requireFeature(this.config.capabilities.partialCancellation);
    const requested = uniqueItems(p.items);
    return this.transactions.mutate(
      `order.modify:${id}`,
      key,
      { ...p, items: requested },
      async (tx) => {
        const order = await this.repository.lock(tx, id);
        checkVersion(order, p.expectedVersion);
        if (!['PLACED', 'PACKED'].includes(order.status))
          throw new AppError(
            409,
            'INVALID_STATUS_TRANSITION',
            'Quantities can only be reduced before shipping.',
          );
        if (order.status === 'PACKED' && !p.repacked)
          throw new AppError(
            400,
            'REPACK_CONFIRMATION_REQUIRED',
            'Confirm that removed items are out of the parcel and it has been repacked.',
          );
        const changes = requested.map((item) => {
          const existing = order.items.find((i) => i.productId === item.productId);
          if (!existing || item.quantity >= existing.quantity)
            throw new AppError(
              400,
              'INVALID_QUANTITY',
              'Only actual quantity reductions of existing products are allowed.',
            );
          return { existing, quantity: item.quantity };
        });
        const quantities = new Map(changes.map((c) => [c.existing.productId, c.quantity]));
        const total = totalAmount(
          order.items.map((i) =>
            lineTotal(i.unitPriceInMinorUnits, quantities.get(i.productId) ?? i.quantity),
          ),
        );
        if (
          total === 0 &&
          order.items.every((i) => (quantities.get(i.productId) ?? i.quantity) === 0)
        )
          return this.fulfilment.cancelLocked(tx, order, p.reason);
        const operationId = randomUUID();
        for (const c of changes) {
          await this.inventory.restore(
            tx,
            c.existing.productId,
            c.existing.quantity - c.quantity,
            id,
            operationId,
            'PARTIAL_CANCELLATION',
          );
          await tx.orderItem.update({
            where: { id: c.existing.id },
            data: {
              quantity: c.quantity,
              lineTotalInMinorUnits: lineTotal(c.existing.unitPriceInMinorUnits, c.quantity),
            },
          });
        }
        const updated = await tx.order.update({
          where: { id },
          data: { totalAmountInMinorUnits: total, version: { increment: 1 } },
        });
        await tx.orderModification.create({
          data: {
            id: operationId,
            orderId: id,
            previousVersion: order.version,
            resultingVersion: updated.version,
            previousTotalInMinorUnits: order.totalAmountInMinorUnits,
            resultingTotalInMinorUnits: total,
            reason: p.reason,
            requestId: context().requestId,
            anonymousSessionId: context().sessionId,
            items: {
              create: changes.map((c) => ({
                orderItemId: c.existing.id,
                productId: c.existing.productId,
                previousQuantity: c.existing.quantity,
                resultingQuantity: c.quantity,
                restoredQuantity: c.existing.quantity - c.quantity,
              })),
            },
          },
        });
        return new MutationReceiptPayload(updated);
      },
    );
  }
}
