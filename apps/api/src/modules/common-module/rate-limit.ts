import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { Config } from '../../config/config';
import { AppError } from './errors';
import { requestContext } from './context';
export interface RedisConnection {
  isReady: boolean;
  eval(script: string, options: { keys: string[]; arguments: string[] }): Promise<unknown>;
  ping(): Promise<string>;
}
const counterScript =
  "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return {n,redis.call('TTL',KEYS[1])}";
export async function consumeLimit(
  redis: RedisConnection,
  key: string,
  limit: number,
  window: number,
) {
  if (!redis.isReady)
    throw new AppError(
      503,
      'DEPENDENCY_UNAVAILABLE',
      'Rate limiting is temporarily unavailable. Please retry later.',
    );
  let result: unknown;
  try {
    result = await redis.eval(counterScript, {
      keys: [`od:limit:${key}`],
      arguments: [String(window)],
    });
  } catch {
    throw new AppError(
      503,
      'DEPENDENCY_UNAVAILABLE',
      'Rate limiting is temporarily unavailable. Please retry later.',
    );
  }
  const [count, ttl] = result as [number, number];
  if (count > limit)
    throw new AppError(
      429,
      'RATE_LIMIT_EXCEEDED',
      'Too many requests. Please wait before retrying.',
      { retryAfter: Math.max(1, ttl) },
    );
}
export function signedSession(config: Config): RequestHandler {
  const sign = (id: string) => createHmac('sha256', config.SESSION_SECRET).update(id).digest('hex');
  return (req, res, next) => {
    const cookie =
      req.headers.cookie
        ?.split(';')
        .map((s) => s.trim())
        .find((s) => s.startsWith('od_session='))
        ?.slice(11) ?? '';
    const [id = '', digest = ''] = cookie.split('.');
    const valid =
      /^[a-f0-9-]{36}$/.test(id) &&
      /^[a-f0-9]{64}$/.test(digest) &&
      timingSafeEqual(Buffer.from(digest), Buffer.from(sign(id)));
    const sessionId = valid ? id : randomUUID();
    if (!valid)
      res.append(
        'Set-Cookie',
        `od_session=${sessionId}.${sign(sessionId)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${config.NODE_ENV === 'production' ? '; Secure' : ''}`,
      );
    const requestId = randomUUID();
    res.setHeader('X-Request-Id', requestId);
    requestContext.run({ requestId, sessionId }, () => next());
  };
}
export function rateLimit(redis: RedisConnection, config: Config): RequestHandler {
  return async (req, _res, next) => {
    try {
      if (req.path === '/api/health' || req.path === '/api/readiness') return next();
      const session = requestContext.getStore()!.sessionId;
      const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
      const ip = createHmac('sha256', config.SESSION_SECRET)
        .update(req.ip ?? 'unknown')
        .digest('hex')
        .slice(0, 32);
      await Promise.all([
        consumeLimit(
          redis,
          `session:${session}:${write ? 'write' : 'read'}`,
          write ? config.WRITE_LIMIT : config.READ_LIMIT,
          60,
        ),
        consumeLimit(redis, `ip:${ip}`, config.IP_LIMIT, 60),
        ...(write ? [consumeLimit(redis, 'write-overload', config.SERVICE_WRITE_LIMIT, 60)] : []),
      ]);
      next();
    } catch (error) {
      next(error);
    }
  };
}
