import 'reflect-metadata';
import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createClient } from 'redis';
import sharp from 'sharp';
import { createApp } from '../src/app';
import { parseConfig } from '../src/config/config';
import { seedCatalogue } from '../prisma/catalogue';
import { InventoryTypes } from '../src/modules/common-module/types';
import { InventoryService } from '../src/modules/inventory-module/inventory.service';
import { randomUUID } from 'node:crypto';
import { RateLimitDouble } from './rate-limit-double';
const databaseUrl =
  process.env.TEST_DATABASE_URL ??
  'postgresql://orderdesk:orderdesk_local@localhost:5432/orderdesk_test?connection_limit=6';
if (!new URL(databaseUrl).pathname.endsWith('_test'))
  throw new Error('Integration tests require an isolated database ending _test');
const parsedConfig = parseConfig({
  ...process.env,
  NODE_ENV: 'test',
  DATABASE_URL: databaseUrl,
  REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15',
  SESSION_SECRET: 'test-session-secret-32-characters-long',
  OTP_SECRET: 'test-otp-secret-32-characters-long',
  READ_LIMIT: '10000',
  WRITE_LIMIT: '10000',
  IP_LIMIT: '100000',
  SERVICE_WRITE_LIMIT: '100000',
  MOCK_OTP_INSPECTION: 'false',
});
const config = {
  ...parsedConfig,
  capabilities: {
    ...parsedConfig.capabilities,
    mobileVerification: false,
    deliveryDetails: false,
    partialCancellation: false,
    packingEvidence: false,
    deliveryEvidence: false,
    deliveredStatus: false,
  },
};
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
const second = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
const barrier = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
const redis =
  process.env.TEST_RATE_LIMIT_DOUBLE === 'true'
    ? new RateLimitDouble()
    : createClient({ url: config.REDIS_URL });
redis.on('error', () => {});
const { app, container } = createApp(prisma, redis, config);
const app2 = createApp(second, redis, config).app;
const enhancedConfig = {
  ...config,
  capabilities: {
    ...config.capabilities,
    mobileVerification: true,
    deliveryDetails: true,
    partialCancellation: true,
    packingEvidence: true,
    deliveryEvidence: true,
    deliveredStatus: true,
    mockInspection: true,
  },
};
const enhanced = createApp(prisma, redis, enhancedConfig).app;
const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const place = (quantity = 2, agent = app) =>
  request(agent)
    .post('/api/orders')
    .set('Idempotency-Key', randomUUID())
    .send({ items: [{ productId: id(1), quantity }] });
const transition = (orderId: string, status: string, version: number, agent = app) =>
  request(agent)
    .patch(`/api/orders/${orderId}/status`)
    .set('Idempotency-Key', randomUUID())
    .send({ status, expectedVersion: version });
const cancel = (orderId: string, version = 1, agent = app) =>
  request(agent)
    .post(`/api/orders/${orderId}/cancel`)
    .set('Idempotency-Key', randomUUID())
    .send({ expectedVersion: version, reason: 'Synthetic test cancellation' });
const stock = async () =>
  (await prisma.product.findUniqueOrThrow({ where: { id: id(1) } })).availableStock;
beforeAll(async () => {
  await Promise.all([prisma.$connect(), second.$connect(), barrier.$connect(), redis.connect()]);
});
afterAll(async () => {
  await Promise.all([
    prisma.$disconnect(),
    second.$disconnect(),
    barrier.$disconnect(),
    redis.quit(),
  ]);
});
beforeEach(async () => {
  vi.restoreAllMocks();
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "orderEvidence", "orderModificationItem", "orderModification", "orderStatusHistory", "inventoryMovement", "orderItem", "idempotencyRequest", "order", "customerAddress", "customer", "mobileVerification", "product" RESTART IDENTITY CASCADE',
  );
  await redis.flushDb();
  await seedCatalogue(prisma);
});
async function race(
  table: 'product' | 'order',
  rowId: string,
  first: () => PromiseLike<request.Response>,
  other: () => PromiseLike<request.Response>,
) {
  let release!: () => void;
  let locked!: () => void;
  const ready = new Promise<void>((resolve) => {
    locked = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const lock = barrier.$transaction(
    async (tx) => {
      if (table === 'product')
        await tx.$queryRaw`SELECT id FROM product WHERE id=${rowId}::uuid FOR UPDATE`;
      else await tx.$queryRaw`SELECT id FROM "order" WHERE id=${rowId}::uuid FOR UPDATE`;
      locked();
      await gate;
    },
    { timeout: 15000 },
  );
  await ready;
  const a = Promise.resolve(first());
  const b = Promise.resolve(other());
  try {
    const deadline = Date.now() + 6000;
    let waiting = 0;
    while (Date.now() < deadline) {
      const rows = await barrier.$queryRaw<
        { n: bigint }[]
      >`SELECT count(*)::bigint AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'`;
      waiting = Number(rows[0]!.n);
      if (waiting >= 2) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(
      waiting,
      'both contenders must be waiting on actual database locks',
    ).toBeGreaterThanOrEqual(2);
  } finally {
    release();
    await lock;
  }
  return Promise.all([a, b]);
}
describe('core order integrity', () => {
  it('places a successful single-product order with correct money, stock and history', async () => {
    const r = await place();
    expect(r.status).toBe(201);
    expect(await stock()).toBe(3);
    const d = await request(app).get(`/api/orders/${r.body.id}`);
    expect(d.body.totalAmountInMinorUnits).toBe(179800);
    expect(d.body.history).toHaveLength(1);
    expect(await prisma.inventoryMovement.count({ where: { orderId: r.body.id } })).toBe(1);
  });
  it('places a multi-product order atomically', async () => {
    const r = await request(app)
      .post('/api/orders')
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [
          { productId: id(1), quantity: 2 },
          { productId: id(2), quantity: 1 },
        ],
      });
    expect(r.status).toBe(201);
    expect(await stock()).toBe(3);
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: r.body.id } })).totalAmountInMinorUnits,
    ).toBe(429700);
  });
  it('rolls back A=5 when B=0, with no order or movement', async () => {
    const r = await request(app)
      .post('/api/orders')
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [
          { productId: id(1), quantity: 2 },
          { productId: id(5), quantity: 1 },
        ],
      });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(await stock()).toBe(5);
    expect(await prisma.order.count()).toBe(0);
    expect(
      await prisma.inventoryMovement.count({ where: { movementType: 'ORDER_PLACEMENT' } }),
    ).toBe(0);
  });
  it('rejects insufficient stock', async () => {
    expect((await place(6)).status).toBe(409);
    expect(await stock()).toBe(5);
  });
  it('rolls back an injected failure after order creation and stock deduction', async () => {
    vi.spyOn(
      container.get<InventoryService>(InventoryTypes.service),
      'record',
    ).mockRejectedValueOnce(new Error('injected'));
    expect((await place()).status).toBe(500);
    expect(await stock()).toBe(5);
    expect(await prisma.order.count()).toBe(0);
    expect(await prisma.idempotencyRequest.count()).toBe(0);
  });
  it('retains historical price and name snapshots', async () => {
    const r = await place();
    await prisma.product.update({
      where: { id: id(1) },
      data: { priceInMinorUnits: 1, name: 'Changed' },
    });
    const d = await request(app).get(`/api/orders/${r.body.id}`);
    expect(d.body.items[0].unitPriceInMinorUnits).toBe(89900);
    expect(d.body.items[0].productNameSnapshot).toBe('Wireless Mouse');
  });
  it('rejects empty orders, duplicate products and unknown fields', async () => {
    for (const body of [
      { items: [] },
      {
        items: [
          { productId: id(1), quantity: 1 },
          { productId: id(1), quantity: 1 },
        ],
      },
      { items: [{ productId: id(1), quantity: 1 }], total: 1 },
    ])
      expect(
        (await request(app).post('/api/orders').set('Idempotency-Key', randomUUID()).send(body))
          .status,
      ).toBe(400);
  });
  for (const quantity of [0, -1, 1.5, 1000, '2'])
    it(`rejects quantity ${quantity}`, async () => {
      expect((await place(quantity as number)).status).toBe(400);
      expect(await stock()).toBe(5);
    });
  it('rejects nonexistent products', async () => {
    expect(
      (
        await request(app)
          .post('/api/orders')
          .set('Idempotency-Key', randomUUID())
          .send({ items: [{ productId: randomUUID(), quantity: 1 }] })
      ).status,
    ).toBe(404);
  });
  it('packs then ships, rejects skipped and backward transitions', async () => {
    const r = await place();
    expect((await transition(r.body.id, 'SHIPPED', 1)).status).toBe(409);
    expect((await transition(r.body.id, 'PACKED', 1)).status).toBe(200);
    expect((await transition(r.body.id, 'PLACED', 2)).status).toBe(409);
    expect((await transition(r.body.id, 'SHIPPED', 2)).status).toBe(200);
    expect((await cancel(r.body.id, 3)).status).toBe(409);
  });
  for (const packed of [false, true])
    it(`restores stock exactly once from ${packed ? 'packed' : 'placed'}`, async () => {
      const r = await place();
      if (packed) await transition(r.body.id, 'PACKED', 1);
      const key = randomUUID(),
        version = packed ? 2 : 1;
      const body = { expectedVersion: version };
      const url = `/api/orders/${r.body.id}/cancel`;
      expect((await request(app).post(url).set('Idempotency-Key', key).send(body)).status).toBe(
        200,
      );
      expect(await stock()).toBe(5);
      expect((await request(app).post(url).set('Idempotency-Key', key).send(body)).status).toBe(
        200,
      );
      expect((await cancel(r.body.id, version + 1)).status).toBe(409);
      expect(await stock()).toBe(5);
    });
  it('replays placement and rejects changed payload with the same key', async () => {
    const key = randomUUID(),
      body = { items: [{ productId: id(1), quantity: 2 }] };
    const a = await request(app).post('/api/orders').set('Idempotency-Key', key).send(body);
    const b = await request(app).post('/api/orders').set('Idempotency-Key', key).send(body);
    expect(a.body).toEqual(b.body);
    expect(await stock()).toBe(3);
    expect(
      (
        await request(app)
          .post('/api/orders')
          .set('Idempotency-Key', key)
          .send({ items: [{ productId: id(1), quantity: 1 }] })
      ).status,
    ).toBe(409);
  });
  it('shares cancellation semantics between status and dedicated endpoints', async () => {
    const r = await place();
    const key = randomUUID();
    const a = await request(app)
      .patch(`/api/orders/${r.body.id}/status`)
      .set('Idempotency-Key', key)
      .send({ expectedVersion: 1, status: 'CANCELLED' });
    const b = await request(app)
      .post(`/api/orders/${r.body.id}/cancel`)
      .set('Idempotency-Key', key)
      .send({ expectedVersion: 1 });
    expect(a.status).toBe(200);
    expect(a.body).toEqual(b.body);
    expect(await stock()).toBe(5);
  });
  it('searches, combines dates and statuses, paginates and validates ranges', async () => {
    const r = await place();
    await place(1);
    await transition(r.body.id, 'PACKED', 1);
    const list = await request(app)
      .get('/api/orders')
      .query({
        search: r.body.orderReference.toLowerCase().slice(2),
        status: 'PACKED',
        from: new Date(Date.now() - 60000).toISOString(),
        to: new Date(Date.now() + 60000).toISOString(),
        pageSize: 1,
      });
    expect(list.body.total).toBe(1);
    expect(list.body.data[0].id).toBe(r.body.id);
    expect(
      (
        await request(app)
          .get('/api/orders')
          .query({ from: '2026-02-02T00:00:00Z', to: '2026-01-01T00:00:00Z' })
      ).status,
    ).toBe(400);
  });
  it('retains state through a new client/app and repeated seed', async () => {
    const r = await place();
    await seedCatalogue(prisma);
    expect(await stock()).toBe(3);
    expect((await request(app2).get(`/api/orders/${r.body.id}`)).status).toBe(200);
  });
  it('enforces feature flags on backend endpoints', async () => {
    const r = await place();
    expect(
      (
        await request(app)
          .patch(`/api/orders/${r.body.id}/items`)
          .set('Idempotency-Key', randomUUID())
          .send({
            expectedVersion: 1,
            reason: 'Reduce one',
            items: [{ productId: id(1), quantity: 1 }],
          })
      ).body.error.code,
    ).toBe('FEATURE_DISABLED');
    expect(
      (
        await request(app)
          .post('/api/verifications/mobile/send')
          .send({ mobileNumber: '+919000000001' })
      ).body.error.code,
    ).toBe('FEATURE_DISABLED');
    expect((await transition(r.body.id, 'DELIVERED', 1)).body.error.code).toBe('FEATURE_DISABLED');
  });
});
describe('coordinated real PostgreSQL contention across API instances', () => {
  it('allows only one of 4 and 3 units when stock is 5', async () => {
    const results = await race(
      'product',
      id(1),
      () => place(4),
      () => place(3, app2),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const orders = await prisma.order.findMany();
    expect(orders).toHaveLength(1);
    expect(await stock()).toBe(5 - orders[0]!.totalAmountInMinorUnits / 89900);
  });
  it('restores once under concurrent cancellations', async () => {
    const r = await place();
    const results = await race(
      'order',
      r.body.id,
      () => cancel(r.body.id),
      () => cancel(r.body.id, 1, app2),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await stock()).toBe(5);
    expect(
      await prisma.inventoryMovement.count({
        where: { orderId: r.body.id, movementType: 'ORDER_CANCELLATION' },
      }),
    ).toBe(1);
  });
  it('serializes shipping against cancellation', async () => {
    const r = await place();
    await transition(r.body.id, 'PACKED', 1);
    const results = await race(
      'order',
      r.body.id,
      () => cancel(r.body.id, 2),
      () => transition(r.body.id, 'SHIPPED', 2, app2),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const o = await prisma.order.findUniqueOrThrow({ where: { id: r.body.id } });
    expect(await stock()).toBe(o.status === 'SHIPPED' ? 3 : 5);
  });
  it('deduplicates concurrent same-key placements', async () => {
    const key = randomUUID(),
      body = { items: [{ productId: id(1), quantity: 2 }] };
    const results = await race(
      'product',
      id(1),
      () => request(app).post('/api/orders').set('Idempotency-Key', key).send(body),
      () => request(app2).post('/api/orders').set('Idempotency-Key', key).send(body),
    );
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(results[0]!.body).toEqual(results[1]!.body);
    expect(await stock()).toBe(3);
  });
});
describe('enhanced operations and security', () => {
  async function customer(agent = request.agent(enhanced), mobile = '+919000000001') {
    const sent = await agent.post('/api/verifications/mobile/send').send({ mobileNumber: mobile });
    expect(sent.status).toBe(200);
    const inbox = await agent.get(
      `/api/verifications/mobile/${sent.body.challengeId}/mock-delivery`,
    );
    expect(inbox.status).toBe(200);
    const proof = await agent
      .post('/api/verifications/mobile/verify')
      .send({ challengeId: sent.body.challengeId, code: inbox.body.code });
    expect(proof.status).toBe(200);
    return { agent, proof: proof.body.verificationProof, mobile };
  }
  async function enhancedOrder(quantity = 3) {
    const c = await customer();
    const r = await c.agent
      .post('/api/orders')
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [{ productId: id(1), quantity }],
        customerName: 'Synthetic Customer',
        mobileNumber: c.mobile,
        verificationProof: c.proof,
        deliveryAddress: {
          addressLine1: '12 Test Street',
          city: 'Pune',
          state: 'Maharashtra',
          postalCode: '411001',
          country: 'India',
        },
      });
    expect(r.status).toBe(201);
    return { ...c, orderId: r.body.id };
  }
  it('consumes proof only on successful placement and binds it to session/mobile', async () => {
    const c = await customer();
    const body = {
      items: [{ productId: id(1), quantity: 6 }],
      customerName: 'Synthetic Customer',
      mobileNumber: c.mobile,
      verificationProof: c.proof,
      deliveryAddress: {
        addressLine1: '12 Test Street',
        city: 'Pune',
        state: 'Maharashtra',
        postalCode: '411001',
        country: 'India',
      },
    };
    expect(
      (await c.agent.post('/api/orders').set('Idempotency-Key', randomUUID()).send(body)).status,
    ).toBe(409);
    expect(
      (
        await request(enhanced)
          .post('/api/orders')
          .set('Idempotency-Key', randomUUID())
          .send({ ...body, items: [{ productId: id(1), quantity: 1 }] })
      ).body.error.code,
    ).toBe('VERIFICATION_REQUIRED');
    expect(
      (
        await c.agent
          .post('/api/orders')
          .set('Idempotency-Key', randomUUID())
          .send({ ...body, items: [{ productId: id(1), quantity: 2 }] })
      ).status,
    ).toBe(201);
    expect(
      (
        await c.agent
          .post('/api/orders')
          .set('Idempotency-Key', randomUUID())
          .send({ ...body, items: [{ productId: id(1), quantity: 1 }] })
      ).body.error.code,
    ).toBe('VERIFICATION_REQUIRED');
  });
  it('reduces quantities, preserves status time, then restores only the remainder on cancel', async () => {
    const c = await enhancedOrder();
    const original = await prisma.order.findUniqueOrThrow({ where: { id: c.orderId } });
    const r = await c.agent
      .patch(`/api/orders/${c.orderId}/items`)
      .set('Idempotency-Key', randomUUID())
      .send({
        expectedVersion: 1,
        reason: 'Customer needs fewer',
        items: [{ productId: id(1), quantity: 2 }],
      });
    expect(r.status).toBe(200);
    expect(await stock()).toBe(3);
    const changed = await prisma.order.findUniqueOrThrow({ where: { id: c.orderId } });
    expect(changed.statusChangedAtUtc).toEqual(original.statusChangedAtUtc);
    expect(changed.version).toBe(2);
    expect(
      (
        await c.agent
          .post(`/api/orders/${c.orderId}/cancel`)
          .set('Idempotency-Key', randomUUID())
          .send({ expectedVersion: 2, reason: 'Customer cancelled' })
      ).status,
    ).toBe(200);
    expect(await stock()).toBe(5);
  });
  it('cancels if all remaining items are removed', async () => {
    const c = await enhancedOrder();
    const r = await c.agent
      .patch(`/api/orders/${c.orderId}/items`)
      .set('Idempotency-Key', randomUUID())
      .send({
        expectedVersion: 1,
        reason: 'Remove all products',
        items: [{ productId: id(1), quantity: 0 }],
      });
    expect(r.body.status).toBe('CANCELLED');
    expect(await stock()).toBe(5);
  });
  it('rejects stale concurrent quantity reductions', async () => {
    const c = await enhancedOrder();
    const reduction = (quantity: number) =>
      c.agent
        .patch(`/api/orders/${c.orderId}/items`)
        .set('Idempotency-Key', randomUUID())
        .send({
          expectedVersion: 1,
          reason: 'Reduce quantity',
          items: [{ productId: id(1), quantity }],
        });
    const results = await race(
      'order',
      c.orderId,
      () => reduction(2),
      () => reduction(1),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.orderModification.count()).toBe(1);
  });
  it('enforces OTP cooldown, expiry and cumulative attempt limits', async () => {
    const agent = request.agent(enhanced);
    const s = await agent
      .post('/api/verifications/mobile/send')
      .send({ mobileNumber: '+919000000002' });
    expect(
      (
        await agent
          .post('/api/verifications/mobile/resend')
          .send({ challengeId: s.body.challengeId })
      ).status,
    ).toBe(429);
    for (let i = 0; i < 5; i++)
      await agent
        .post('/api/verifications/mobile/verify')
        .send({ challengeId: s.body.challengeId, code: '000000' });
    expect(
      (await prisma.mobileVerification.findUniqueOrThrow({ where: { id: s.body.challengeId } }))
        .status,
    ).toBe('LOCKED');
    const b = await agent
      .post('/api/verifications/mobile/send')
      .send({ mobileNumber: '+919000000003' });
    await prisma.mobileVerification.update({
      where: { id: b.body.challengeId },
      data: { expiresAtUtc: new Date(0) },
    });
    expect(
      (
        await agent
          .post('/api/verifications/mobile/verify')
          .send({ challengeId: b.body.challengeId, code: '000000' })
      ).body.error.code,
    ).toBe('OTP_EXPIRED');
  });
  it('validates real image decoding and associates evidence only with successful transitions', async () => {
    const c = await enhancedOrder();
    const png = await sharp({
      create: { width: 12, height: 12, channels: 3, background: '#193c35' },
    })
      .png()
      .toBuffer();
    const bad = await c.agent
      .post(`/api/orders/${c.orderId}/evidence`)
      .field('expectedVersion', '1')
      .field('evidenceType', 'PACKING_PROOF')
      .attach('file', Buffer.from('not an image'), 'fake.png');
    expect(bad.status).toBe(415);
    const upload = await c.agent
      .post(`/api/orders/${c.orderId}/evidence`)
      .field('expectedVersion', '1')
      .field('evidenceType', 'PACKING_PROOF')
      .attach('file', png, 'proof.png');
    expect(upload.status).toBe(201);
    const packed = await c.agent
      .patch(`/api/orders/${c.orderId}/status`)
      .set('Idempotency-Key', randomUUID())
      .send({ expectedVersion: 1, status: 'PACKED', evidenceIds: [upload.body.id] });
    expect(packed.status).toBe(200);
    expect(
      (await prisma.orderEvidence.findUniqueOrThrow({ where: { id: upload.body.id } }))
        .orderStatusHistoryId,
    ).not.toBeNull();
    expect((await c.agent.get(upload.body.url)).headers['content-type']).toContain('image/webp');
    await transition(c.orderId, 'SHIPPED', 2, enhanced);
    expect((await transition(c.orderId, 'DELIVERED', 3, enhanced)).status).toBe(200);
  });
  it('rejects untrusted origins, excessive bodies and invalid idempotency keys', async () => {
    expect(
      (await request(app).get('/api/products').set('Origin', 'https://untrusted.invalid')).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/orders')
          .send({ pad: 'x'.repeat(70000) })
      ).status,
    ).toBe(413);
    expect(
      (
        await request(app)
          .post('/api/orders')
          .send({ items: [{ productId: id(1), quantity: 1 }] })
      ).status,
    ).toBe(400);
  });
  it('enforces shared session rate limits and exposes Retry-After', async () => {
    const limited = createApp(prisma, redis, { ...config, READ_LIMIT: 1 }).app;
    const agent = request.agent(limited);
    expect((await agent.get('/api/products')).status).toBe(200);
    const r = await agent.get('/api/products');
    expect(r.status).toBe(429);
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
    expect(JSON.stringify(r.body)).not.toContain('Prisma');
  });
});

describe('review regression checks', () => {
  it('accepts date ranges with different explicit offsets', async () => {
    expect(
      (
        await request(app)
          .get('/api/orders')
          .query({ from: '2026-11-26T09:00:00+05:30', to: '2026-11-26T08:00:00Z' })
      ).status,
    ).toBe(200);
  });
  it('rejects negative stock and changes to append-only audit records', async () => {
    await expect(
      prisma.product.update({ where: { id: id(1) }, data: { availableStock: -1 } }),
    ).rejects.toThrow();
    const r = await place();
    const history = await prisma.orderStatusHistory.findFirstOrThrow({
      where: { orderId: r.body.id },
    });
    await expect(
      prisma.orderStatusHistory.update({ where: { id: history.id }, data: { reason: 'Changed' } }),
    ).rejects.toThrow();
    expect(await stock()).toBe(3);
  });
  it('invalidates the previous OTP on resend without resetting attempts', async () => {
    const agent = request.agent(enhanced);
    const s = await agent
      .post('/api/verifications/mobile/send')
      .send({ mobileNumber: '+919000000041' });
    const old = await agent.get(
      '/api/verifications/mobile/' + s.body.challengeId + '/mock-delivery',
    );
    await agent
      .post('/api/verifications/mobile/verify')
      .send({ challengeId: s.body.challengeId, code: '000000' });
    await prisma.mobileVerification.update({
      where: { id: s.body.challengeId },
      data: { lastSentAtUtc: new Date(Date.now() - 31000) },
    });
    expect(
      (
        await agent
          .post('/api/verifications/mobile/resend')
          .send({ challengeId: s.body.challengeId })
      ).status,
    ).toBe(200);
    const current = await agent.get(
      '/api/verifications/mobile/' + s.body.challengeId + '/mock-delivery',
    );
    expect(current.body.code).not.toBe(old.body.code);
    expect(
      (
        await agent
          .post('/api/verifications/mobile/verify')
          .send({ challengeId: s.body.challengeId, code: old.body.code })
      ).body.error.code,
    ).toBe('INVALID_OTP');
    expect(
      (await prisma.mobileVerification.findUniqueOrThrow({ where: { id: s.body.challengeId } }))
        .attemptCount,
    ).toBe(2);
  });
  it('requires repacking, supports repeated reductions and restores only the final allocation', async () => {
    const r = await place(3);
    await transition(r.body.id, 'PACKED', 1);
    const reduce = (quantity: number, expectedVersion: number, repacked: boolean) =>
      request(enhanced)
        .patch('/api/orders/' + r.body.id + '/items')
        .set('Idempotency-Key', randomUUID())
        .send({
          items: [{ productId: id(1), quantity }],
          reason: 'Customer reduces quantity',
          expectedVersion,
          repacked,
        });
    expect((await reduce(2, 2, false)).body.error.code).toBe('REPACK_CONFIRMATION_REQUIRED');
    expect((await reduce(2, 2, true)).status).toBe(200);
    expect((await reduce(1, 3, true)).status).toBe(200);
    expect(await stock()).toBe(4);
    expect((await cancel(r.body.id, 4, enhanced)).status).toBe(200);
    expect(await stock()).toBe(5);
    expect(await prisma.orderModification.count()).toBe(2);
  });
  it('does not attach evidence from an earlier order revision', async () => {
    const r = await place(3);
    const agent = request.agent(enhanced);
    const png = await sharp({
      create: { width: 10, height: 10, channels: 3, background: '#193c35' },
    })
      .png()
      .toBuffer();
    const upload = await agent
      .post('/api/orders/' + r.body.id + '/evidence')
      .field('expectedVersion', '1')
      .field('evidenceType', 'PACKING_PROOF')
      .attach('file', png, 'proof.png');
    expect(upload.status).toBe(201);
    await agent
      .patch('/api/orders/' + r.body.id + '/items')
      .set('Idempotency-Key', randomUUID())
      .send({
        expectedVersion: 1,
        items: [{ productId: id(1), quantity: 2 }],
        reason: 'Reduce quantity',
      });
    const pack = await agent
      .patch('/api/orders/' + r.body.id + '/status')
      .set('Idempotency-Key', randomUUID())
      .send({ expectedVersion: 2, status: 'PACKED', evidenceIds: [upload.body.id] });
    expect(pack.body.error.code).toBe('INVALID_EVIDENCE');
    expect(
      (await prisma.orderEvidence.findUniqueOrThrow({ where: { id: upload.body.id } }))
        .orderStatusHistoryId,
    ).toBeNull();
  });
});

it('omits disabled contact capabilities from historical order responses', async () => {
  const r = await place();
  await prisma.order.update({
    where: { id: r.body.id },
    data: {
      customerNameSnapshot: 'Synthetic historical contact',
      customerMobileSnapshot: '+919000000052',
      deliveryAddressSnapshot: { addressLine1: 'Synthetic Street' },
    },
  });
  const d = await request(app).get('/api/orders/' + r.body.id);
  expect(d.body.customerNameSnapshot).toBeNull();
  expect(d.body.customerMobileSnapshot).toBeNull();
  expect(d.body.deliveryAddressSnapshot).toBeNull();
  const list = await request(app).get('/api/orders');
  expect(list.body.data[0].customerMobileMasked).toBeNull();
});
