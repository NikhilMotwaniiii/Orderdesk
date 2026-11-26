-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";
CREATE SEQUENCE order_reference_seq START 100001;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PLACED', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MovementType" AS ENUM ('INITIAL_STOCK', 'ORDER_PLACEMENT', 'ORDER_CANCELLATION', 'PARTIAL_CANCELLATION');

-- CreateEnum
CREATE TYPE "EvidenceType" AS ENUM ('PACKING_PROOF', 'DELIVERY_PROOF');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'CONSUMED', 'LOCKED');

-- CreateTable
CREATE TABLE "product" (
    "id" UUID NOT NULL,
    "sku" VARCHAR(40) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "category" VARCHAR(60) NOT NULL,
    "priceInMinorUnits" INTEGER NOT NULL,
    "availableStock" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAtUtc" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAtUtc" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer" (
    "id" UUID NOT NULL,
    "fullName" VARCHAR(120) NOT NULL,
    "normalizedMobileNumber" VARCHAR(16) NOT NULL,
    "mobileVerifiedAtUtc" TIMESTAMPTZ(3),
    "createdAtUtc" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAtUtc" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customerAddress" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "addressLine1" VARCHAR(200) NOT NULL,
    "addressLine2" VARCHAR(200),
    "landmark" VARCHAR(120),
    "city" VARCHAR(80) NOT NULL,
    "state" VARCHAR(80) NOT NULL,
    "postalCode" VARCHAR(16) NOT NULL,
    "country" VARCHAR(80) NOT NULL,
    "createdAtUtc" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAtUtc" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customerAddress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order" (
    "id" UUID NOT NULL,
    "orderReference" VARCHAR(32) NOT NULL DEFAULT ('ORD-' || nextval('order_reference_seq'::regclass)::text),
    "customerId" UUID,
    "customerNameSnapshot" VARCHAR(120),
    "customerMobileSnapshot" VARCHAR(16),
    "deliveryAddressSnapshot" JSONB,
    "status" "OrderStatus" NOT NULL DEFAULT 'PLACED',
    "originalTotalAmountInMinorUnits" INTEGER NOT NULL,
    "totalAmountInMinorUnits" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "version" INTEGER NOT NULL DEFAULT 1,
    "cancellationReason" VARCHAR(500),
    "createdAtUtc" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAtUtc" TIMESTAMPTZ(3) NOT NULL,
    "status_changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "packedAtUtc" TIMESTAMPTZ(3),
    "shippedAtUtc" TIMESTAMPTZ(3),
    "deliveredAtUtc" TIMESTAMPTZ(3),
    "cancelledAtUtc" TIMESTAMPTZ(3),

    CONSTRAINT "order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orderItem" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "productNameSnapshot" VARCHAR(120) NOT NULL,
    "productSkuSnapshot" VARCHAR(40) NOT NULL,
    "unitPriceInMinorUnits" INTEGER NOT NULL,
    "originalQuantity" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "lineTotalInMinorUnits" INTEGER NOT NULL,
    "createdAtUtc" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAtUtc" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "orderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orderStatusHistory" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "previousStatus" "OrderStatus",
    "newStatus" "OrderStatus" NOT NULL,
    "reason" VARCHAR(500),
    "anonymousSessionId" UUID,
    "requestId" UUID NOT NULL,
    "createdAtUtc" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orderStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orderModification" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "previousVersion" INTEGER NOT NULL,
    "resultingVersion" INTEGER NOT NULL,
    "previousTotalInMinorUnits" INTEGER NOT NULL,
    "resultingTotalInMinorUnits" INTEGER NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "anonymousSessionId" UUID,
    "requestId" UUID NOT NULL,
    "createdAtUtc" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orderModification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orderModificationItem" (
    "id" UUID NOT NULL,
    "modificationId" UUID NOT NULL,
    "orderItemId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "previousQuantity" INTEGER NOT NULL,
    "resultingQuantity" INTEGER NOT NULL,
    "restoredQuantity" INTEGER NOT NULL,

    CONSTRAINT "orderModificationItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventoryMovement" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "orderId" UUID,
    "operationId" UUID NOT NULL,
    "movementType" "MovementType" NOT NULL,
    "quantityDelta" INTEGER NOT NULL,
    "balanceBefore" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "requestId" UUID,
    "createdAtUtc" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventoryMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orderEvidence" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "orderStatusHistoryId" UUID,
    "orderVersion" INTEGER NOT NULL,
    "evidenceType" "EvidenceType" NOT NULL,
    "storageKey" VARCHAR(80) NOT NULL,
    "mimeType" VARCHAR(40) NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "checksum" VARCHAR(64) NOT NULL,
    "anonymousSessionId" UUID NOT NULL,
    "createdAtUtc" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orderEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mobileVerification" (
    "id" UUID NOT NULL,
    "normalizedMobileNumber" VARCHAR(16) NOT NULL,
    "otpDigest" VARCHAR(64) NOT NULL,
    "proofDigest" VARCHAR(64),
    "status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "resendCount" INTEGER NOT NULL DEFAULT 0,
    "expiresAtUtc" TIMESTAMPTZ(3) NOT NULL,
    "lastSentAtUtc" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAtUtc" TIMESTAMPTZ(3),
    "consumedAtUtc" TIMESTAMPTZ(3),
    "anonymousSessionId" UUID NOT NULL,
    "createdAtUtc" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAtUtc" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "mobileVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotencyRequest" (
    "id" UUID NOT NULL,
    "operation" VARCHAR(100) NOT NULL,
    "idempotencyKey" VARCHAR(128) NOT NULL,
    "requestHash" VARCHAR(64) NOT NULL,
    "responsePayload" JSONB NOT NULL,
    "responseStatus" INTEGER NOT NULL,
    "createdAtUtc" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotencyRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "product_sku_key" ON "product"("sku");

-- CreateIndex
CREATE INDEX "product_isActive_category_name_idx" ON "product"("isActive", "category", "name");

-- CreateIndex
CREATE UNIQUE INDEX "customer_normalizedMobileNumber_key" ON "customer"("normalizedMobileNumber");

-- CreateIndex
CREATE INDEX "customerAddress_customerId_idx" ON "customerAddress"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "order_orderReference_key" ON "order"("orderReference");

-- CreateIndex
CREATE INDEX "order_status_createdAtUtc_id_idx" ON "order"("status", "createdAtUtc" DESC, "id");

-- CreateIndex
CREATE INDEX "order_status_status_changed_at_id_idx" ON "order"("status", "status_changed_at" DESC, "id");

-- CreateIndex
CREATE INDEX "order_createdAtUtc_id_idx" ON "order"("createdAtUtc" DESC, "id");

-- CreateIndex
CREATE INDEX "order_status_changed_at_id_idx" ON "order"("status_changed_at" DESC, "id");

-- CreateIndex
CREATE INDEX "order_customerId_idx" ON "order"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "orderItem_orderId_productId_key" ON "orderItem"("orderId", "productId");

-- CreateIndex
CREATE INDEX "orderStatusHistory_orderId_createdAtUtc_id_idx" ON "orderStatusHistory"("orderId", "createdAtUtc", "id");

-- CreateIndex
CREATE UNIQUE INDEX "orderModification_orderId_resultingVersion_key" ON "orderModification"("orderId", "resultingVersion");

-- CreateIndex
CREATE UNIQUE INDEX "orderModificationItem_modificationId_productId_key" ON "orderModificationItem"("modificationId", "productId");

-- CreateIndex
CREATE INDEX "inventoryMovement_productId_createdAtUtc_id_idx" ON "inventoryMovement"("productId", "createdAtUtc", "id");

-- CreateIndex
CREATE INDEX "inventoryMovement_orderId_idx" ON "inventoryMovement"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "inventoryMovement_operationId_productId_key" ON "inventoryMovement"("operationId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "orderEvidence_storageKey_key" ON "orderEvidence"("storageKey");

-- CreateIndex
CREATE INDEX "orderEvidence_orderId_createdAtUtc_idx" ON "orderEvidence"("orderId", "createdAtUtc");

-- CreateIndex
CREATE INDEX "orderEvidence_orderStatusHistoryId_createdAtUtc_idx" ON "orderEvidence"("orderStatusHistoryId", "createdAtUtc");

-- CreateIndex
CREATE UNIQUE INDEX "mobileVerification_proofDigest_key" ON "mobileVerification"("proofDigest");

-- CreateIndex
CREATE INDEX "mobileVerification_normalizedMobileNumber_createdAtUtc_idx" ON "mobileVerification"("normalizedMobileNumber", "createdAtUtc");

-- CreateIndex
CREATE UNIQUE INDEX "idempotencyRequest_operation_idempotencyKey_key" ON "idempotencyRequest"("operation", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "customerAddress" ADD CONSTRAINT "customerAddress_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order" ADD CONSTRAINT "order_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orderItem" ADD CONSTRAINT "orderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orderItem" ADD CONSTRAINT "orderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orderStatusHistory" ADD CONSTRAINT "orderStatusHistory_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orderModification" ADD CONSTRAINT "orderModification_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orderModificationItem" ADD CONSTRAINT "orderModificationItem_modificationId_fkey" FOREIGN KEY ("modificationId") REFERENCES "orderModification"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orderModificationItem" ADD CONSTRAINT "orderModificationItem_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "orderItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventoryMovement" ADD CONSTRAINT "inventoryMovement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventoryMovement" ADD CONSTRAINT "inventoryMovement_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orderEvidence" ADD CONSTRAINT "orderEvidence_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orderEvidence" ADD CONSTRAINT "orderEvidence_orderStatusHistoryId_fkey" FOREIGN KEY ("orderStatusHistoryId") REFERENCES "orderStatusHistory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Domain invariants that Prisma does not express.
ALTER TABLE product ADD CONSTRAINT product_stock_nonnegative CHECK ("availableStock" >= 0),
  ADD CONSTRAINT product_price_bounds CHECK ("priceInMinorUnits" BETWEEN 0 AND 2000000000);
ALTER TABLE "order" ADD CONSTRAINT order_amount_bounds CHECK (
  "totalAmountInMinorUnits" >= 0 AND "originalTotalAmountInMinorUnits" >= "totalAmountInMinorUnits" AND "originalTotalAmountInMinorUnits" <= 2000000000),
  ADD CONSTRAINT order_version_positive CHECK (version > 0);
ALTER TABLE "orderItem" ADD CONSTRAINT item_quantity_bounds CHECK ("originalQuantity" BETWEEN 1 AND 999 AND quantity BETWEEN 0 AND "originalQuantity"),
  ADD CONSTRAINT item_money_consistent CHECK ("unitPriceInMinorUnits" >= 0 AND "lineTotalInMinorUnits"::bigint = "unitPriceInMinorUnits"::bigint * quantity);
ALTER TABLE "inventoryMovement" ADD CONSTRAINT movement_balance_consistent CHECK (
  "balanceBefore" >= 0 AND "balanceAfter" >= 0 AND "balanceAfter"::bigint = "balanceBefore"::bigint + "quantityDelta"),
  ADD CONSTRAINT movement_sign_consistent CHECK (
    ("movementType" = 'INITIAL_STOCK' AND "quantityDelta" >= 0) OR
    ("movementType" = 'ORDER_PLACEMENT' AND "quantityDelta" < 0) OR
    ("movementType" IN ('ORDER_CANCELLATION', 'PARTIAL_CANCELLATION') AND "quantityDelta" > 0));
ALTER TABLE "orderModificationItem" ADD CONSTRAINT modification_reduction CHECK (
  "resultingQuantity" >= 0 AND "previousQuantity" > "resultingQuantity" AND "restoredQuantity" = "previousQuantity" - "resultingQuantity");
ALTER TABLE "mobileVerification" ADD CONSTRAINT verification_attempt_bounds CHECK ("attemptCount" BETWEEN 0 AND 5 AND "resendCount" BETWEEN 0 AND 2);
CREATE INDEX order_reference_contains ON "order" USING GIN ("orderReference" gin_trgm_ops);

-- Audits are append-only. TRUNCATE is intentionally reserved for guarded test/reset tooling.
CREATE FUNCTION reject_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Audit records are append-only'; END;
$$;
CREATE TRIGGER inventory_movement_immutable BEFORE UPDATE OR DELETE ON "inventoryMovement" FOR EACH ROW EXECUTE FUNCTION reject_audit_mutation();
CREATE TRIGGER status_history_immutable BEFORE UPDATE OR DELETE ON "orderStatusHistory" FOR EACH ROW EXECUTE FUNCTION reject_audit_mutation();
CREATE TRIGGER modification_immutable BEFORE UPDATE OR DELETE ON "orderModification" FOR EACH ROW EXECUTE FUNCTION reject_audit_mutation();
CREATE TRIGGER modification_item_immutable BEFORE UPDATE OR DELETE ON "orderModificationItem" FOR EACH ROW EXECUTE FUNCTION reject_audit_mutation();
