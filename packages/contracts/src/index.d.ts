export type OrderStatus = 'PLACED' | 'PACKED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
export interface Capabilities {
  mode: 'assignment' | 'enhanced';
  mobileVerification: boolean;
  deliveryDetails: boolean;
  partialCancellation: boolean;
  packingEvidence: boolean;
  deliveryEvidence: boolean;
  deliveredStatus: boolean;
  requirePackingEvidence: boolean;
  requireDeliveryEvidence: boolean;
  mockInspection: boolean;
}
export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  priceInMinorUnits: number;
  availableStock: number;
}
export interface Address {
  addressLine1: string;
  addressLine2?: string;
  landmark?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}
export interface OrderItem {
  id: string;
  productId: string;
  productNameSnapshot: string;
  productSkuSnapshot: string;
  unitPriceInMinorUnits: number;
  originalQuantity: number;
  quantity: number;
  lineTotalInMinorUnits: number;
}
export interface OrderSummary {
  id: string;
  orderReference: string;
  status: OrderStatus;
  totalAmountInMinorUnits: number;
  originalTotalAmountInMinorUnits: number;
  version: number;
  currency: string;
  createdAtUtc: string;
  modifiedAtUtc: string;
  statusChangedAtUtc: string;
  distinctProducts: number;
  totalQuantity: number;
  customerNameSnapshot: string | null;
  customerMobileMasked: string | null;
}
export interface HistoryEntry {
  id: string;
  previousStatus: OrderStatus | null;
  newStatus: OrderStatus;
  reason: string | null;
  createdAtUtc: string;
}
export interface Modification {
  id: string;
  previousVersion: number;
  resultingVersion: number;
  reason: string;
  previousTotalInMinorUnits: number;
  resultingTotalInMinorUnits: number;
  createdAtUtc: string;
  items: {
    productId: string;
    previousQuantity: number;
    resultingQuantity: number;
    restoredQuantity: number;
  }[];
}
export interface Evidence {
  id: string;
  evidenceType: 'PACKING_PROOF' | 'DELIVERY_PROOF';
  orderVersion: number;
  orderStatusHistoryId: string | null;
  createdAtUtc: string;
  url: string;
}
export interface OrderDetail extends OrderSummary {
  items: OrderItem[];
  history: HistoryEntry[];
  modifications: Modification[];
  evidence: Evidence[];
  allowedActions: OrderStatus[];
  cancellationReason: string | null;
  customerMobileSnapshot: string | null;
  deliveryAddressSnapshot: Address | null;
}
export interface Movement {
  id: string;
  productId: string;
  orderId: string | null;
  movementType: string;
  quantityDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  createdAtUtc: string;
  order: { orderReference: string } | null;
}
export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}
export interface MutationReceipt {
  id: string;
  orderReference: string;
  status: OrderStatus;
  version: number;
}
export interface Dashboard {
  counts: Record<OrderStatus, number>;
  recent: OrderSummary[];
  packing: OrderSummary[];
  dispatch: OrderSummary[];
  lowStock: Product[];
  scope: string;
}
export interface CreateOrder {
  items: { productId: string; quantity: number }[];
  verificationProof?: string;
  customerName?: string;
  mobileNumber?: string;
  deliveryAddress?: Address;
}
