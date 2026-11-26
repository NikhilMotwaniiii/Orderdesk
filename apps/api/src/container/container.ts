import 'reflect-metadata';
import { Container } from 'inversify';
import type { PrismaClient } from '@prisma/client';
import type { Config } from '../config/config';
import type { RedisConnection } from '../modules/common-module/rate-limit';
import {
  CommonTypes,
  OrderTypes,
  ProductTypes,
  InventoryTypes,
  CustomerTypes,
  VerificationTypes,
  EvidenceTypes,
} from '../modules/common-module/types';
import { TransactionManager } from '../modules/common-module/transaction';
import { ProductRepository } from '../modules/product-module/product.repository';
import { ProductService } from '../modules/product-module/product.service';
import { OrderRepository } from '../modules/order-module/repositories/order.repository';
import { OrderReadService } from '../modules/order-module/services/order.service';
import { OrderPlacementService } from '../modules/order-module/services/order-placement.service';
import { OrderFulfilmentService } from '../modules/order-module/services/order-fulfilment.service';
import { OrderModificationService } from '../modules/order-module/services/order-modification.service';
import { InventoryService } from '../modules/inventory-module/inventory.service';
import { CustomerService } from '../modules/customer-module/customer.service';
import { VerificationService } from '../modules/verification-module/verification.service';
import { MockSmsProvider } from '../modules/verification-module/sms.provider';
import { EvidenceService } from '../modules/evidence-module/evidence.service';
import { LocalStorageProvider } from '../modules/evidence-module/storage.provider';
import { UploadLimit } from '../modules/evidence-module/evidence.controller';
import '../modules/product-module/product.controller';
import '../modules/order-module/controllers/order.controller';
import '../modules/verification-module/verification.controller';
import '../modules/health-module/health.controller';
export function createContainer(prisma: PrismaClient, redis: RedisConnection, config: Config) {
  const c = new Container({ defaultScope: 'Singleton' });
  c.bind(CommonTypes.prisma).toConstantValue(prisma);
  c.bind(CommonTypes.redis).toConstantValue(redis);
  c.bind(CommonTypes.config).toConstantValue(config);
  c.bind(CommonTypes.transaction).to(TransactionManager);
  c.bind(ProductTypes.repository).to(ProductRepository);
  c.bind(ProductTypes.service).to(ProductService);
  c.bind(OrderTypes.repository).to(OrderRepository);
  c.bind(OrderTypes.read).to(OrderReadService);
  c.bind(OrderTypes.placement).to(OrderPlacementService);
  c.bind(OrderTypes.fulfilment).to(OrderFulfilmentService);
  c.bind(OrderTypes.modification).to(OrderModificationService);
  c.bind(InventoryTypes.service).to(InventoryService);
  c.bind(CustomerTypes.service).to(CustomerService);
  c.bind(VerificationTypes.service).to(VerificationService);
  c.bind(VerificationTypes.sms).to(MockSmsProvider);
  c.bind(EvidenceTypes.service).to(EvidenceService);
  c.bind(EvidenceTypes.storage).to(LocalStorageProvider);
  c.bind(UploadLimit).toSelf();
  return c;
}
