import type { OrderStatus } from '@prisma/client';
export function allowedActions(status: OrderStatus, delivered: boolean): OrderStatus[] {
  switch (status) {
    case 'PLACED':
      return ['PACKED', 'CANCELLED'];
    case 'PACKED':
      return ['SHIPPED', 'CANCELLED'];
    case 'SHIPPED':
      return delivered ? ['DELIVERED'] : [];
    default:
      return [];
  }
}
