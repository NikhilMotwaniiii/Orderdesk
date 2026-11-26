import 'reflect-metadata';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { Prisma, PrismaClient } from '@prisma/client';
import { createApp } from '../src/app';
import { parseConfig } from '../src/config/config';
import { RateLimitDouble } from './rate-limit-double';
import { api, ApiError, validationMessages } from '../../web/src/lib/api-client';
const prisma = new PrismaClient({
  datasources: {
    db: { url: 'postgresql://test:test@127.0.0.1:1/orderdesk_test?connect_timeout=1' },
  },
});
afterAll(() => prisma.$disconnect());
const redis = new RateLimitDouble();
const config = parseConfig({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://test:test@localhost/test',
  REDIS_URL: 'redis://localhost:6379',
  SESSION_SECRET: 'test-session-secret-32-characters-long',
  OTP_SECRET: 'test-otp-secret-32-characters-long',
  READ_LIMIT: '10000',
  WRITE_LIMIT: '10000',
  IP_LIMIT: '100000',
  SERVICE_WRITE_LIMIT: '100000',
});
const { app } = createApp(prisma, redis, config);
const id = '10000000-0000-4000-8000-000000000001';
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  redis.isReady = true;
});
function envelope(response: request.Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.body.error.code).toBe(code);
  expect(response.body.error.message.length).toBeGreaterThan(5);
  expect(response.body.requestId).toBe(response.headers['x-request-id']);
  expect(response.body).not.toHaveProperty('stack');
}
describe('API request boundaries and error transport (no database required)', () => {
  for (const [method, path, body] of [
    ['post', '/api/orders', { items: [{ productId: id, quantity: '2' }] }],
    ['post', '/api/orders', { items: [{ productId: id, quantity: 1 }], customerName: '   ' }],
    [
      'post',
      '/api/orders',
      {
        items: [{ productId: id, quantity: 1 }],
        deliveryAddress: {
          addressLine1: '   ',
          city: '  ',
          state: '  ',
          country: '  ',
          postalCode: '   ',
        },
      },
    ],
    ['post', '/api/orders', []],
    ['patch', `/api/orders/${id}/status`, { status: 'UNKNOWN', expectedVersion: 1 }],
    ['patch', `/api/orders/${id}/status`, { status: 'PACKED', expectedVersion: 2147483648 }],
    ['post', `/api/orders/${id}/cancel`, { expectedVersion: 1, reason: '   ' }],
    [
      'patch',
      `/api/orders/${id}/items`,
      { expectedVersion: 1, reason: 'reduce', items: [{ productId: id, quantity: -1 }] },
    ],
    ['post', '/api/verifications/mobile/send', { mobileNumber: '123' }],
    ['post', '/api/verifications/mobile/resend', { challengeId: 'bad' }],
    ['post', '/api/verifications/mobile/verify', { challengeId: id, code: 'abc123' }],
  ] as const)
    it(`rejects invalid ${method} ${path} ${JSON.stringify(body)}`, async () => {
      const call = method === 'patch' ? request(app).patch(path) : request(app).post(path);
      envelope(await call.send(body), 400, 'VALIDATION_ERROR');
    });
  for (const path of [
    '/api/products?stock=invalid',
    '/api/products?page=1.5',
    '/api/products?unknown=1',
    '/api/products/bad',
    `/api/products/${id}/movements?page=0`,
    '/api/orders?pageSize=101',
    '/api/orders?from=2026-02-30',
    '/api/orders?from=2026-W48',
    '/api/orders?status=bad',
    '/api/orders/bad',
    '/api/orders/%ZZ',
    '/api/orders/bad/history',
    '/api/orders/bad/evidence',
    `/api/orders/${id}/evidence/bad`,
    '/api/verifications/mobile/bad/mock-delivery',
  ])
    it(`rejects invalid GET ${path}`, async () =>
      envelope(await request(app).get(path), 400, 'VALIDATION_ERROR'));
  it('preserves deeply nested field messages and excludes submitted values', async () => {
    const response = await request(app)
      .post('/api/orders')
      .send({ items: [{ productId: id, quantity: 0 }] });
    envelope(response, 400, 'VALIDATION_ERROR');
    expect(response.body.error.details.fields).toContainEqual({
      field: 'items.0.quantity',
      messages: expect.arrayContaining([expect.any(String)]),
    });
    expect(JSON.stringify(response.body)).not.toContain(id);
  });
  it('rejects non-JSON mutations with 415', async () =>
    envelope(
      await request(app).post('/api/orders').type('text').send('hello'),
      415,
      'UNSUPPORTED_MEDIA_TYPE',
    ));
  it('requires multipart evidence uploads', async () =>
    envelope(
      await request(app)
        .post('/api/orders/' + id + '/evidence')
        .send({ expectedVersion: 1 }),
      415,
      'UNSUPPORTED_MEDIA_TYPE',
    ));
  it('validates multipart versions before accessing the database', async () =>
    envelope(
      await request(app)
        .post('/api/orders/' + id + '/evidence')
        .field('expectedVersion', '2147483648')
        .field('evidenceType', 'PACKING_PROOF'),
      400,
      'VALIDATION_ERROR',
    ));
  it('rejects unexpected multipart fields', async () =>
    envelope(
      await request(app)
        .post('/api/orders/' + id + '/evidence')
        .field('expectedVersion', '1')
        .field('evidenceType', 'PACKING_PROOF')
        .attach('unexpected', Buffer.from('test'), 'test.png'),
      400,
      'INVALID_EVIDENCE',
    ));
  it('rejects malformed multipart boundaries', async () =>
    envelope(
      await request(app)
        .post('/api/orders/' + id + '/evidence')
        .set('Content-Type', 'multipart/form-data')
        .send('invalid'),
      400,
      'INVALID_EVIDENCE',
    ));
  it('rejects oversized evidence', async () =>
    envelope(
      await request(app)
        .post('/api/orders/' + id + '/evidence')
        .field('expectedVersion', '1')
        .field('evidenceType', 'PACKING_PROOF')
        .attach('file', Buffer.alloc(5 * 1024 * 1024 + 1), 'test.png'),
      413,
      'INVALID_EVIDENCE',
    ));
  it('rejects unsupported JSON charset', async () =>
    envelope(
      await request(app)
        .post('/api/orders')
        .set('Content-Type', 'application/json; charset=iso-8859-1')
        .send('{}'),
      415,
      'UNSUPPORTED_MEDIA_TYPE',
    ));
  it('rejects malformed JSON', async () =>
    envelope(
      await request(app).post('/api/orders').set('Content-Type', 'application/json').send('{'),
      400,
      'VALIDATION_ERROR',
    ));
  it('rejects oversized JSON', async () =>
    envelope(
      await request(app)
        .post('/api/orders')
        .send({ value: 'x'.repeat(70000) }),
      413,
      'PAYLOAD_TOO_LARGE',
    ));
  it('rejects unknown routes', async () =>
    envelope(await request(app).get('/api/unknown'), 404, 'NOT_FOUND'));
  it('rejects untrusted origins', async () =>
    envelope(
      await request(app).get('/api/config').set('Origin', 'https://untrusted.example'),
      403,
      'ORIGIN_REJECTED',
    ));
  it('returns 404 for evidence belonging to a missing order', async () => {
    vi.spyOn(prisma.order, 'findUnique').mockResolvedValueOnce(null);
    envelope(await request(app).get(`/api/orders/${id}/evidence`), 404, 'ORDER_NOT_FOUND');
  });
  it('returns 503 for database startup failures', async () => {
    vi.spyOn(prisma.product, 'findFirst').mockRejectedValueOnce(
      new Prisma.PrismaClientInitializationError(
        'private connection information',
        '6.19.3',
        'P1001',
      ),
    );
    const response = await request(app).get(`/api/products/${id}`);
    envelope(response, 503, 'DEPENDENCY_UNAVAILABLE');
    expect(response.text).not.toContain('private connection');
  });
  it('keeps unexpected SyntaxError internal', async () => {
    vi.spyOn(prisma.product, 'findFirst').mockRejectedValueOnce(
      new SyntaxError('private implementation'),
    );
    const response = await request(app).get(`/api/products/${id}`);
    envelope(response, 500, 'INTERNAL_ERROR');
    expect(response.text).not.toContain('private implementation');
  });
  it('fails closed when rate limiting is unavailable', async () => {
    redis.isReady = false;
    envelope(await request(app).get('/api/config'), 503, 'DEPENDENCY_UNAVAILABLE');
  });
  it('returns a usable Retry-After for throttling', async () => {
    const limited = createApp(prisma, new RateLimitDouble(), { ...config, IP_LIMIT: 1 }).app;
    await request(limited).get('/api/config');
    const response = await request(limited).get('/api/config');
    envelope(response, 429, 'RATE_LIMIT_EXCEEDED');
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
  });
  it('passes the actual HTTP validation response through the browser client', async () => {
    const response = await request(app)
      .post('/api/orders')
      .send({ items: [{ productId: id, quantity: 0 }] });
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify(response.body), { status: response.status }),
        ),
    );
    try {
      await api('/orders', { method: 'POST' });
      throw new Error('Expected API failure');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      const failure = error as ApiError;
      expect(failure.status).toBe(400);
      expect(failure.requestId).toBe(response.body.requestId);
      expect(validationMessages(failure).join(' ')).toContain('items.0.quantity');
    }
  });
});
