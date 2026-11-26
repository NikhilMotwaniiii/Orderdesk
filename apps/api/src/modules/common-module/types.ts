export const CommonTypes = {
  prisma: Symbol.for('common.prisma'),
  config: Symbol.for('common.config'),
  redis: Symbol.for('common.redis'),
  transaction: Symbol.for('common.transaction'),
};
export const OrderTypes = {
  repository: Symbol.for('order.repository'),
  read: Symbol.for('order.read'),
  placement: Symbol.for('order.placement'),
  fulfilment: Symbol.for('order.fulfilment'),
  modification: Symbol.for('order.modification'),
};
export const ProductTypes = {
  repository: Symbol.for('product.repository'),
  service: Symbol.for('product.service'),
};
export const InventoryTypes = { service: Symbol.for('inventory.service') };
export const CustomerTypes = { service: Symbol.for('customer.service') };
export const VerificationTypes = {
  service: Symbol.for('verification.service'),
  sms: Symbol.for('verification.sms'),
};
export const EvidenceTypes = {
  service: Symbol.for('evidence.service'),
  storage: Symbol.for('evidence.storage'),
};
