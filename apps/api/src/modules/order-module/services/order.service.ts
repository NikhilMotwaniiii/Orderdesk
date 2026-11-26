import { inject, injectable } from 'inversify';
import { CommonTypes, OrderTypes, ProductTypes } from '../../common-module/types';
import type { Config } from '../../../config/config';
import { OrderRepository, type SummaryRecord } from '../repositories/order.repository';
import { AppError } from '../../common-module/errors';
import { allowedActions } from '../helpers/order-status.helper';
import { ListOrdersPayload } from '../payloads/order.payloads';
import type { ProductServiceInterface } from '../../product-module/product.service';
export const summary = (o: SummaryRecord, showCustomer: boolean) => {
  const { items, customerMobileSnapshot, ...rest } = o;
  return {
    ...rest,
    customerNameSnapshot: showCustomer ? o.customerNameSnapshot : null,
    distinctProducts: items.filter((i) => i.quantity > 0).length,
    totalQuantity: items.reduce((a, i) => a + i.quantity, 0),
    customerMobileMasked:
      showCustomer && customerMobileSnapshot
        ? `${customerMobileSnapshot.slice(0, 3)} •••••• ${customerMobileSnapshot.slice(-4)}`
        : null,
  };
};
export interface OrderReadInterface {
  list(p: ListOrdersPayload): ReturnType<OrderReadService['list']>;
  detail(id: string): ReturnType<OrderReadService['detail']>;
  dashboard(): ReturnType<OrderReadService['dashboard']>;
}
@injectable()
export class OrderReadService implements OrderReadInterface {
  constructor(
    @inject(OrderTypes.repository) private readonly repository: OrderRepository,
    @inject(CommonTypes.config) private readonly config: Config,
    @inject(ProductTypes.service) private readonly products: ProductServiceInterface,
  ) {}
  async list(p: ListOrdersPayload) {
    const page = await this.repository.list(p);
    return {
      ...page,
      data: page.data.map((o) => summary(o, this.config.capabilities.mobileVerification)),
    };
  }
  async detail(id: string) {
    const o = await this.repository.find(id);
    if (!o) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    return {
      ...summary(o, this.config.capabilities.mobileVerification),
      items: o.items,
      history: o.history,
      modifications: o.modifications,
      evidence: o.evidence
        .filter((e) =>
          e.evidenceType === 'PACKING_PROOF'
            ? this.config.capabilities.packingEvidence
            : this.config.capabilities.deliveryEvidence,
        )
        .map((e) => ({ ...e, url: `/api/orders/${id}/evidence/${e.id}` })),
      cancellationReason: o.cancellationReason,
      customerMobileSnapshot: this.config.capabilities.mobileVerification
        ? o.customerMobileSnapshot
        : null,
      deliveryAddressSnapshot: this.config.capabilities.deliveryDetails
        ? o.deliveryAddressSnapshot
        : null,
      allowedActions: allowedActions(o.status, this.config.capabilities.deliveredStatus),
    };
  }
  async dashboard() {
    const [rows, recent, packing, dispatch, lowStock] = await Promise.all([
      this.repository.counts(),
      this.list(Object.assign(new ListOrdersPayload(), { pageSize: 5 })),
      this.list(
        Object.assign(new ListOrdersPayload(), { status: 'PLACED', pageSize: 5, direction: 'asc' }),
      ),
      this.list(
        Object.assign(new ListOrdersPayload(), { status: 'PACKED', pageSize: 5, direction: 'asc' }),
      ),
      this.products.list('', undefined, 'low'),
    ]);
    const counts = { PLACED: 0, PACKED: 0, SHIPPED: 0, DELIVERED: 0, CANCELLED: 0 };
    for (const row of rows) counts[row.status] = row._count._all;
    return {
      counts,
      recent: recent.data,
      packing: packing.data,
      dispatch: dispatch.data,
      lowStock,
      scope: 'All time · current order statuses',
    };
  }
}
