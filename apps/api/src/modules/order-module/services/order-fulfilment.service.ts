import { randomUUID } from 'node:crypto';
import { inject, injectable } from 'inversify';
import { CommonTypes, InventoryTypes, OrderTypes } from '../../common-module/types';
import type { Config } from '../../../config/config';
import { TransactionManager } from '../../common-module/transaction';
import { AppError, requireFeature } from '../../common-module/errors';
import { context } from '../../common-module/context';
import type { InventoryServiceInterface } from '../../inventory-module/inventory.service';
import { OrderRepository } from '../repositories/order.repository';
import { allowedActions } from '../helpers/order-status.helper';
import {
  MutationReceiptPayload,
  type StatusPayload,
  type CancelOrderPayload,
} from '../payloads/order.payloads';
import type { Tx } from '../../common-module/base';
import type { order, orderItem } from '@prisma/client';
export type LockedOrder = order & { items: orderItem[] };
export function checkVersion(order: order, expected: number) {
  if (order.version !== expected)
    throw new AppError(
      409,
      'ORDER_VERSION_CONFLICT',
      'Another operation changed this order. Review the latest version.',
      { id: order.id, version: order.version, status: order.status },
    );
}
export interface FulfilmentInterface {
  status(id: string, p: StatusPayload, key?: string): ReturnType<OrderFulfilmentService['status']>;
  cancel(
    id: string,
    p: CancelOrderPayload,
    key?: string,
  ): ReturnType<OrderFulfilmentService['cancel']>;
  cancelLocked(
    tx: Tx,
    order: LockedOrder,
    reason?: string,
  ): ReturnType<OrderFulfilmentService['cancelLocked']>;
}
@injectable()
export class OrderFulfilmentService implements FulfilmentInterface {
  constructor(
    @inject(CommonTypes.transaction) private readonly transactions: TransactionManager,
    @inject(OrderTypes.repository) private readonly repository: OrderRepository,
    @inject(InventoryTypes.service) private readonly inventory: InventoryServiceInterface,
    @inject(CommonTypes.config) private readonly config: Config,
  ) {}
  cancel(id: string, p: CancelOrderPayload, key?: string) {
    return this.transactions.mutate(`order.cancel:${id}`, key, p, async (tx) => {
      const order = await this.repository.lock(tx, id);
      checkVersion(order, p.expectedVersion);
      return this.cancelLocked(tx, order, p.reason);
    });
  }
  async cancelLocked(tx: Tx, order: LockedOrder, reason?: string) {
    if (
      !allowedActions(order.status, this.config.capabilities.deliveredStatus).includes('CANCELLED')
    )
      throw new AppError(
        409,
        order.status === 'CANCELLED' ? 'ORDER_ALREADY_CANCELLED' : 'INVALID_STATUS_TRANSITION',
        'Only placed or packed orders can be cancelled.',
      );
    if (this.config.capabilities.partialCancellation && !reason)
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'A cancellation reason is required in enhanced operations.',
      );
    const operationId = randomUUID();
    for (const item of order.items)
      await this.inventory.restore(
        tx,
        item.productId,
        item.quantity,
        order.id,
        operationId,
        'ORDER_CANCELLATION',
      );
    const now = new Date();
    const updated = await tx.order.update({
      where: { id: order.id },
      data: {
        status: 'CANCELLED',
        version: { increment: 1 },
        cancellationReason: reason,
        cancelledAtUtc: now,
        statusChangedAtUtc: now,
      },
    });
    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        previousStatus: order.status,
        newStatus: 'CANCELLED',
        reason,
        requestId: context().requestId,
        anonymousSessionId: context().sessionId,
      },
    });
    return new MutationReceiptPayload(updated);
  }
  status(id: string, p: StatusPayload, key?: string) {
    // Both entry points deliberately use the exact same cancellation service and idempotency scope.
    if (p.status === 'CANCELLED') {
      if (p.evidenceIds?.length)
        throw new AppError(400, 'INVALID_EVIDENCE', 'Cancellation does not accept evidence.');
      return this.cancel(
        id,
        { expectedVersion: p.expectedVersion, ...(p.reason ? { reason: p.reason } : {}) },
        key,
      );
    }
    if (p.status === 'DELIVERED') requireFeature(this.config.capabilities.deliveredStatus);
    return this.transactions.mutate(`order.status:${id}`, key, p, async (tx) => {
      const order = await this.repository.lock(tx, id);
      checkVersion(order, p.expectedVersion);
      if (
        !allowedActions(order.status, this.config.capabilities.deliveredStatus).includes(p.status)
      )
        throw new AppError(
          409,
          'INVALID_STATUS_TRANSITION',
          `Cannot change ${order.status.toLowerCase()} to ${p.status.toLowerCase()}.`,
        );
      const type =
        p.status === 'PACKED'
          ? 'PACKING_PROOF'
          : p.status === 'DELIVERED'
            ? 'DELIVERY_PROOF'
            : null;
      const ids = p.evidenceIds ?? [];
      if (ids.length) {
        requireFeature(
          type === 'PACKING_PROOF'
            ? this.config.capabilities.packingEvidence
            : type === 'DELIVERY_PROOF'
              ? this.config.capabilities.deliveryEvidence
              : false,
        );
        if (new Set(ids).size !== ids.length)
          throw new AppError(400, 'INVALID_EVIDENCE', 'Duplicate evidence identifiers.');
        const valid = await tx.orderEvidence.count({
          where: {
            id: { in: ids },
            orderId: id,
            orderVersion: order.version,
            orderStatusHistoryId: null,
            anonymousSessionId: context().sessionId,
            evidenceType: type!,
            createdAtUtc: { gt: new Date(Date.now() - 3600000) },
          },
        });
        if (valid !== ids.length)
          throw new AppError(
            409,
            'INVALID_EVIDENCE',
            'Evidence is expired, from another session, or belongs to an earlier order revision.',
          );
      }
      if (
        !ids.length &&
        ((p.status === 'PACKED' && this.config.capabilities.requirePackingEvidence) ||
          (p.status === 'DELIVERED' && this.config.capabilities.requireDeliveryEvidence))
      )
        throw new AppError(
          400,
          'INVALID_EVIDENCE',
          'Attach evidence before confirming this transition.',
        );
      const now = new Date();
      const updated = await tx.order.update({
        where: { id },
        data: {
          status: p.status,
          version: { increment: 1 },
          statusChangedAtUtc: now,
          ...(p.status === 'PACKED'
            ? { packedAtUtc: now }
            : p.status === 'SHIPPED'
              ? { shippedAtUtc: now }
              : { deliveredAtUtc: now }),
        },
      });
      const history = await tx.orderStatusHistory.create({
        data: {
          orderId: id,
          previousStatus: order.status,
          newStatus: p.status,
          reason: p.reason,
          requestId: context().requestId,
          anonymousSessionId: context().sessionId,
        },
      });
      if (ids.length)
        await tx.orderEvidence.updateMany({
          where: { id: { in: ids } },
          data: { orderStatusHistoryId: history.id, orderVersion: updated.version },
        });
      return new MutationReceiptPayload(updated);
    });
  }
}
