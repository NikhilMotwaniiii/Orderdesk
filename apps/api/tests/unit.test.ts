import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { allowedActions } from '../src/modules/order-module/helpers/order-status.helper';
import { lineTotal, totalAmount } from '../src/modules/common-module/money';
import { canonical } from '../src/modules/common-module/transaction';
import { uniqueItems } from '../src/modules/order-module/services/order-placement.service';
import {
  CreateOrderPayload,
  ModifyOrderPayload,
  ListOrdersPayload,
} from '../src/modules/order-module/payloads/order.payloads';
import { parseConfig } from '../src/config/config';
import type { OrderStatus } from '@prisma/client';
const states: OrderStatus[] = ['PLACED', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
describe('state machine', () => {
  for (const enhanced of [false, true])
    for (const from of states)
      for (const to of states)
        it(`${enhanced ? 'enhanced' : 'assignment'} ${from} → ${to}`, () => {
          const expected =
            (from === 'PLACED' && ['PACKED', 'CANCELLED'].includes(to)) ||
            (from === 'PACKED' && ['SHIPPED', 'CANCELLED'].includes(to)) ||
            (enhanced && from === 'SHIPPED' && to === 'DELIVERED');
          expect(allowedActions(from, enhanced).includes(to)).toBe(expected);
        });
});
describe('money and payloads', () => {
  it('uses integer paise', () => {
    expect(lineTotal(249900, 3)).toBe(749700);
    expect(totalAmount([89900, 249900])).toBe(339800);
  });
  it('rejects oversized and negative money', () => {
    expect(() => lineTotal(2_000_000_000, 2)).toThrow();
    expect(() => lineTotal(-1, 1)).toThrow();
  });
  it('canonicalizes object keys but preserves array order', () => {
    expect(canonical({ b: 2, a: { d: 4, c: 3 } })).toBe(canonical({ a: { c: 3, d: 4 }, b: 2 }));
    expect(canonical([1, 2])).not.toBe(canonical([2, 1]));
  });
  it('rejects duplicate product entries', () => {
    expect(() => uniqueItems([{ productId: 'a' }, { productId: 'a' }])).toThrow('Each product');
  });
  it('orders product locks deterministically', () => {
    expect(uniqueItems([{ productId: 'b' }, { productId: 'a' }]).map((i) => i.productId)).toEqual([
      'a',
      'b',
    ]);
  });
  for (const quantity of [0, -1, 1.5, 1000, '2'])
    it(`rejects quantity ${quantity}`, () => {
      const p = plainToInstance(CreateOrderPayload, {
        items: [{ productId: '10000000-0000-4000-8000-000000000001', quantity }],
      });
      expect(
        validateSync(p, { whitelist: true, forbidNonWhitelisted: true }).length,
      ).toBeGreaterThan(0);
    });
  it('rejects empty and unknown fields', () => {
    expect(validateSync(plainToInstance(CreateOrderPayload, { items: [] })).length).toBeGreaterThan(
      0,
    );
    expect(
      validateSync(
        plainToInstance(CreateOrderPayload, {
          items: [{ productId: '10000000-0000-4000-8000-000000000001', quantity: 1 }],
          price: 1,
        }),
        { whitelist: true, forbidNonWhitelisted: true },
      ).length,
    ).toBeGreaterThan(0);
  });
  it('requires a version and reduction reason', () => {
    expect(validateSync(plainToInstance(ModifyOrderPayload, { items: [] })).length).toBeGreaterThan(
      0,
    );
  });
  it('bounds list pagination and restricts sorting', () => {
    expect(
      validateSync(
        plainToInstance(ListOrdersPayload, { pageSize: '101', sort: 'customerMobileSnapshot' }),
      ).length,
    ).toBeGreaterThan(0);
  });
});
describe('server-controlled capabilities', () => {
  const base = {
    DATABASE_URL: 'postgresql://localhost/test',
    REDIS_URL: 'redis://localhost',
    SESSION_SECRET: 's'.repeat(32),
    OTP_SECRET: 'o'.repeat(32),
  };
  it('requires a dedicated database for load-test mode', () => {
    expect(() => parseConfig({ ...base, LOAD_TEST_MODE: 'true' })).toThrow();
    expect(
      parseConfig({
        ...base,
        DATABASE_URL: 'postgresql://localhost/orderdesk_load',
        LOAD_TEST_MODE: 'true',
      }).LOAD_TEST_MODE,
    ).toBe(true);
  });
  it('defaults to assignment mode', () => {
    const c = parseConfig(base);
    expect(c.capabilities.mobileVerification).toBe(false);
    expect(c.capabilities.partialCancellation).toBe(false);
  });
  it('enables enhanced operations', () => {
    expect(parseConfig({ ...base, APP_MODE: 'enhanced' }).capabilities.deliveredStatus).toBe(true);
  });
  it('rejects inconsistent flags', () => {
    expect(() => parseConfig({ ...base, FEATURE_DELIVERY_DETAILS: 'true' })).toThrow();
    expect(() => parseConfig({ ...base, REQUIRE_PACKING_EVIDENCE: 'true' })).toThrow();
  });
  it('forbids production OTP inspection', () => {
    expect(() =>
      parseConfig({ ...base, NODE_ENV: 'production', MOCK_OTP_INSPECTION: 'true' }),
    ).toThrow();
  });
  it('rejects malformed booleans', () => {
    expect(() => parseConfig({ ...base, FEATURE_DELIVERED_STATUS: 'yes' })).toThrow();
  });
});
