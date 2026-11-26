import { inject } from 'inversify';
import { controller, httpGet } from 'inversify-express-utils';
import { PrismaClient } from '@prisma/client';
import { CommonTypes } from '../common-module/types';
import type { Config } from '../../config/config';
import type { RedisConnection } from '../common-module/rate-limit';
import { AppError } from '../common-module/errors';
@controller('/api')
export class HealthController {
  constructor(
    @inject(CommonTypes.prisma) private readonly prisma: PrismaClient,
    @inject(CommonTypes.redis) private readonly redis: RedisConnection,
    @inject(CommonTypes.config) private readonly config: Config,
  ) {}
  @httpGet('/config') capabilities() {
    return {
      ...this.config.capabilities,
      loadTestEnvironment: this.config.LOAD_TEST_MODE ?? false,
    };
  }
  @httpGet('/health') health() {
    return { status: 'ok' };
  }
  @httpGet('/readiness') async readiness() {
    try {
      await Promise.all([this.prisma.$queryRaw`SELECT 1`, this.redis.ping()]);
      return { status: 'ready' };
    } catch {
      throw new AppError(503, 'DEPENDENCY_UNAVAILABLE', 'Required dependencies are unavailable.');
    }
  }
}
