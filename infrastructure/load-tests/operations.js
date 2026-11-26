import http from 'k6/http';
import { check, sleep, fail } from 'k6';
import { Counter, Rate } from 'k6/metrics';
if (__ENV.ALLOW_SYNTHETIC_LOAD !== 'true')
  throw new Error(
    'Load tests require ALLOW_SYNTHETIC_LOAD=true and a dedicated synthetic database.',
  );
const base = __ENV.BASE_URL || 'http://localhost:4000';
if (!/^http:\/\/(localhost|127\.0\.0\.1|api)(:\d+)?$/.test(base))
  throw new Error('Only a local synthetic environment is allowed.');
const businessConflicts = new Counter('business_conflicts');
const unexpected = new Rate('unexpected_failures');
export const options = {
  stages: __ENV.SMOKE_VUS
    ? [
        { duration: __ENV.SMOKE_DURATION || '20s', target: Number(__ENV.SMOKE_VUS) },
        { duration: '3s', target: 0 },
      ]
    : [
        { duration: '30s', target: 50 },
        { duration: '30s', target: 100 },
        { duration: '30s', target: 250 },
        { duration: '30s', target: 500 },
        { duration: '1m', target: 1000 },
        { duration: '20s', target: 0 },
      ],
  thresholds: {
    'http_req_duration{kind:read}': ['p(95)<300'],
    'http_req_duration{kind:write}': ['p(95)<500'],
    unexpected_failures: ['rate<0.01'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(95)', 'p(99)', 'max'],
};
const headers = (key) => ({
  'Content-Type': 'application/json',
  ...(key ? { 'Idempotency-Key': key } : {}),
});
function observe(r) {
  const conflict = r.status === 409;
  businessConflicts.add(conflict ? 1 : 0);
  unexpected.add(r.status >= 500 || r.status === 0);
  check(r, { 'expected response': () => (r.status >= 200 && r.status < 300) || conflict });
}
export function setup() {
  const r = http.get(`${base}/api/config`);
  if (r.status !== 200 || r.json('mode') !== 'assignment' || !r.json('loadTestEnvironment'))
    fail('Run the load profile in assignment mode.');
  const p = http.get(`${base}/api/products`).json();
  return {
    runId: Date.now().toString(36),
    products: p.filter((product) => product.availableStock > 0).map((product) => product.id),
  };
}
export default function (data) {
  // Each VU has its own cookie jar, so office NAT does not collapse sessions.
  const choose = Math.random();
  if (choose < 0.35) {
    observe(http.get(`${base}/api/products`, { tags: { kind: 'read' } }));
  } else if (choose < 0.75) {
    const r = http.get(
      `${base}/api/orders?status=${choose < 0.55 ? 'PLACED' : 'PACKED'}&pageSize=15`,
      { tags: { kind: 'read' } },
    );
    observe(r);
    if (r.status === 200 && r.json('data').length) {
      observe(http.get(`${base}/api/orders/${r.json('data')[0].id}`, { tags: { kind: 'read' } }));
    }
  } else {
    const key = `load-${data.runId}-${__VU}-${__ITER}`;
    const product = data.products[(__VU + __ITER) % data.products.length];
    const r = http.post(
      `${base}/api/orders`,
      JSON.stringify({ items: [{ productId: product, quantity: 1 }] }),
      { headers: headers(key), tags: { kind: 'write' } },
    );
    observe(r);
    if (r.status === 201) {
      const id = r.json('id');
      const packed = http.patch(
        `${base}/api/orders/${id}/status`,
        JSON.stringify({ expectedVersion: 1, status: 'PACKED' }),
        { headers: headers(`${key}-pack`), tags: { kind: 'write' } },
      );
      observe(packed);
      if (packed.status === 200) {
        observe(
          http.post(`${base}/api/orders/${id}/cancel`, JSON.stringify({ expectedVersion: 2 }), {
            headers: headers(`${key}-cancel`),
            tags: { kind: 'write' },
          }),
        );
      }
    }
  }
  sleep(3 + Math.random() * 4);
}
