import 'dotenv/config';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';
import type { Capabilities } from '@orderdesk/contracts';

loadEnv({ path: '../../.env', quiet: true });
const flag = z
  .preprocess((x) => (x === '' ? undefined : x), z.enum(['true', 'false']).optional())
  .transform((x) => (x === undefined ? undefined : x === 'true'));
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().startsWith('postgresql://'),
  REDIS_URL: z.string().url(),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
  APP_MODE: z.enum(['assignment', 'enhanced']).default('assignment'),
  SESSION_SECRET: z.string().min(32),
  OTP_SECRET: z.string().min(32),
  EVIDENCE_DIRECTORY: z.string().default('./uploads'),
  MOCK_OTP_INSPECTION: flag,
  LOAD_TEST_MODE: flag,
  FEATURE_MOBILE_VERIFICATION: flag,
  FEATURE_DELIVERY_DETAILS: flag,
  FEATURE_PARTIAL_CANCELLATION: flag,
  FEATURE_PACKING_EVIDENCE: flag,
  FEATURE_DELIVERY_EVIDENCE: flag,
  FEATURE_DELIVERED_STATUS: flag,
  REQUIRE_PACKING_EVIDENCE: flag,
  REQUIRE_DELIVERY_EVIDENCE: flag,
  READ_LIMIT: z.coerce.number().int().positive().default(120),
  WRITE_LIMIT: z.coerce.number().int().positive().default(30),
  IP_LIMIT: z.coerce.number().int().positive().default(6000),
  SERVICE_WRITE_LIMIT: z.coerce.number().int().positive().default(3000),
  OTP_SEND_15_LIMIT: z.coerce.number().int().positive().default(3),
  OTP_SEND_24_LIMIT: z.coerce.number().int().positive().default(5),
  OTP_VERIFY_LIMIT: z.coerce.number().int().positive().default(10),
  UPLOAD_LIMIT: z.coerce.number().int().positive().default(10),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
});
export function parseConfig(env: NodeJS.ProcessEnv) {
  const raw = schema.parse(env);
  if (
    raw.LOAD_TEST_MODE &&
    (raw.NODE_ENV === 'production' || !new URL(raw.DATABASE_URL).pathname.endsWith('_load'))
  )
    throw new Error('Load-test mode requires a non-production database ending _load');
  const enhanced = raw.APP_MODE === 'enhanced';
  const capabilities: Capabilities = {
    mode: raw.APP_MODE,
    mobileVerification: raw.FEATURE_MOBILE_VERIFICATION ?? enhanced,
    deliveryDetails: raw.FEATURE_DELIVERY_DETAILS ?? enhanced,
    partialCancellation: raw.FEATURE_PARTIAL_CANCELLATION ?? enhanced,
    packingEvidence: raw.FEATURE_PACKING_EVIDENCE ?? enhanced,
    deliveryEvidence: raw.FEATURE_DELIVERY_EVIDENCE ?? enhanced,
    deliveredStatus: raw.FEATURE_DELIVERED_STATUS ?? enhanced,
    requirePackingEvidence: raw.REQUIRE_PACKING_EVIDENCE ?? false,
    requireDeliveryEvidence: raw.REQUIRE_DELIVERY_EVIDENCE ?? false,
    mockInspection: raw.MOCK_OTP_INSPECTION ?? false,
  };
  if (capabilities.deliveryDetails && !capabilities.mobileVerification)
    throw new Error('Delivery details require mobile verification');
  if (capabilities.deliveryEvidence && !capabilities.deliveredStatus)
    throw new Error('Delivery evidence requires delivered status');
  if (capabilities.requirePackingEvidence && !capabilities.packingEvidence)
    throw new Error('Required packing evidence must be enabled');
  if (capabilities.requireDeliveryEvidence && !capabilities.deliveryEvidence)
    throw new Error('Required delivery evidence must be enabled');
  if (capabilities.mockInspection && raw.NODE_ENV === 'production')
    throw new Error('Mock inspection is forbidden in production');
  return { ...raw, capabilities };
}
export type Config = ReturnType<typeof parseConfig>;
