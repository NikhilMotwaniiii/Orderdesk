import { randomUUID } from 'node:crypto';
import { inject, injectable } from 'inversify';
import { CommonTypes, CustomerTypes, InventoryTypes } from '../../common-module/types';
import { TransactionManager } from '../../common-module/transaction';
import { AppError } from '../../common-module/errors';
import { lineTotal, totalAmount } from '../../common-module/money';
import type { InventoryServiceInterface } from '../../inventory-module/inventory.service';
import type { CustomerServiceInterface } from '../../customer-module/customer.service';
import { context } from '../../common-module/context';
import { CreateOrderPayload, MutationReceiptPayload } from '../payloads/order.payloads';
export function uniqueItems<T extends { productId: string }>(items: T[]) {
  const normalized = items.map((item) => ({ ...item, productId: item.productId.toLowerCase() }));
  if (new Set(normalized.map((i) => i.productId)).size !== items.length)
    throw new AppError(400, 'DUPLICATE_PRODUCT', 'Each product must appear once.');
  return normalized.sort((a, b) => a.productId.localeCompare(b.productId));
}
export interface PlacementInterface {
  create(p: CreateOrderPayload, key?: string): ReturnType<OrderPlacementService['create']>;
}
@injectable()
export class OrderPlacementService implements PlacementInterface {
  constructor(
    @inject(CommonTypes.transaction) private readonly transactions: TransactionManager,
    @inject(InventoryTypes.service) private readonly inventory: InventoryServiceInterface,
    @inject(CustomerTypes.service) private readonly customers: CustomerServiceInterface,
  ) {}
  create(p: CreateOrderPayload, key?: string) {
    const items = uniqueItems(p.items);
    return this.transactions.mutate(
      'order.place',
      key,
      { ...p, items },
      async (tx) => {
        const customer = await this.customers.forOrder(tx, p);
        const lines = [];
        for (const item of items) {
          const product = await this.inventory.allocate(tx, item.productId, item.quantity);
          lines.push({
            productId: product.id,
            productNameSnapshot: product.name,
            productSkuSnapshot: product.sku,
            unitPriceInMinorUnits: product.priceInMinorUnits,
            originalQuantity: item.quantity,
            quantity: item.quantity,
            lineTotalInMinorUnits: lineTotal(product.priceInMinorUnits, item.quantity),
            balance: product.availableStock,
          });
        }
        const total = totalAmount(lines.map((l) => l.lineTotalInMinorUnits));
        const order = await tx.order.create({
          data: {
            ...customer,
            totalAmountInMinorUnits: total,
            originalTotalAmountInMinorUnits: total,
            items: { create: lines.map(({ balance: _balance, ...line }) => line) },
            history: {
              create: {
                newStatus: 'PLACED',
                requestId: context().requestId,
                anonymousSessionId: context().sessionId,
              },
            },
          },
        });
        const operationId = randomUUID();
        for (const line of lines)
          await this.inventory.record(
            tx,
            line.productId,
            -line.quantity,
            line.balance,
            order.id,
            operationId,
            'ORDER_PLACEMENT',
          );
        return new MutationReceiptPayload(order);
      },
      201,
    );
  }
}
