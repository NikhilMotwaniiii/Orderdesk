import { injectable } from 'inversify';
import type { MovementType } from '@prisma/client';
import type { Tx } from '../common-module/base';
import { AppError } from '../common-module/errors';
import { context } from '../common-module/context';
export interface InventoryServiceInterface {
  allocate(tx: Tx, productId: string, quantity: number): ReturnType<InventoryService['allocate']>;
  restore(
    tx: Tx,
    productId: string,
    quantity: number,
    orderId: string,
    operationId: string,
    type: MovementType,
  ): Promise<void>;
  record(
    tx: Tx,
    productId: string,
    delta: number,
    balance: number,
    orderId: string,
    operationId: string,
    type: MovementType,
  ): Promise<void>;
}
@injectable()
export class InventoryService implements InventoryServiceInterface {
  async allocate(tx: Tx, productId: string, quantity: number) {
    const changed = await tx.product.updateMany({
      where: { id: productId, isActive: true, availableStock: { gte: quantity } },
      data: { availableStock: { decrement: quantity } },
    });
    const product = await tx.product.findUnique({ where: { id: productId } });
    if (!product || !product.isActive)
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'A selected product is unavailable.', {
        productId,
      });
    if (!changed.count)
      throw new AppError(
        409,
        'INSUFFICIENT_STOCK',
        `${product.name} has insufficient stock. No order was created and no stock was deducted.`,
        {
          productId,
          productName: product.name,
          requestedQuantity: quantity,
          availableQuantity: product.availableStock,
        },
      );
    return product;
  }
  async record(
    tx: Tx,
    productId: string,
    delta: number,
    balance: number,
    orderId: string,
    operationId: string,
    movementType: MovementType,
  ) {
    await tx.inventoryMovement.create({
      data: {
        productId,
        orderId,
        operationId,
        movementType,
        quantityDelta: delta,
        balanceBefore: balance - delta,
        balanceAfter: balance,
        requestId: context().requestId,
      },
    });
  }
  async restore(
    tx: Tx,
    productId: string,
    quantity: number,
    orderId: string,
    operationId: string,
    type: MovementType,
  ) {
    if (!quantity) return;
    const product = await tx.product.update({
      where: { id: productId },
      data: { availableStock: { increment: quantity } },
    });
    await this.record(tx, productId, quantity, product.availableStock, orderId, operationId, type);
  }
}
