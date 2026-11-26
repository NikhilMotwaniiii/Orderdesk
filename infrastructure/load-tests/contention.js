import http from 'k6/http';
import { check } from 'k6';
if (__ENV.ALLOW_SYNTHETIC_LOAD !== 'true' || !__ENV.PRODUCT_ID)
  throw new Error('Explicit synthetic guard and PRODUCT_ID required.');
const base = __ENV.BASE_URL || 'http://localhost:4000';
if (!/^http:\/\/(localhost|127\.0\.0\.1|api)(:\d+)?$/.test(base))
  throw new Error('Only local synthetic environments are allowed.');
export const options = { vus: 20, iterations: 20 };
export function setup() {
  const r = http.get(`${base}/api/config`);
  if (r.status !== 200 || !r.json('loadTestEnvironment'))
    throw new Error('A dedicated load-enabled API is required.');
  return { runId: Date.now().toString(36) };
}
export default function (data) {
  const cancel = __ENV.ORDER_ID;
  const path = cancel ? `/api/orders/${cancel}/cancel` : '/api/orders';
  const payload = cancel
    ? { expectedVersion: Number(__ENV.ORDER_VERSION || 1) }
    : { items: [{ productId: __ENV.PRODUCT_ID, quantity: 1 }] };
  const r = http.post(`${base}${path}`, JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': `contention-${data.runId}-${__VU}-${__ITER}`,
    },
  });
  check(r, {
    'success or expected business conflict': (response) =>
      [200, 201, 409].includes(response.status),
  });
}
