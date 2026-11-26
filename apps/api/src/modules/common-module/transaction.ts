import { createHash } from 'node:crypto';
import { inject, injectable } from 'inversify';
import { Prisma, PrismaClient } from '@prisma/client';
import { CommonTypes } from './types';
import { AppError } from './errors';
import type { Tx } from './base';
import type { MutationReceipt } from '@orderdesk/contracts';

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(',')}}`;
  return JSON.stringify(value);
}
@injectable()
export class TransactionManager {
  constructor(@inject(CommonTypes.prisma) private readonly prisma: PrismaClient) {}
  async mutate(
    operation: string,
    key: string | undefined,
    payload: unknown,
    run: (tx: Tx) => Promise<MutationReceipt>,
    status = 200,
  ): Promise<MutationReceipt> {
    if (!key || !/^[A-Za-z0-9_-]{8,128}$/.test(key))
      throw new AppError(
        400,
        'IDEMPOTENCY_KEY_REQUIRED',
        'Supply an Idempotency-Key of 8–128 letters, digits, dashes or underscores.',
      );
    const requestHash = createHash('sha256').update(canonical(payload)).digest('hex');
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            // Serializes only the same logical operation; the unique constraint remains the final guard.
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${operation + ':' + key}, 0))`;
            const previous = await tx.idempotencyRequest.findUnique({
              where: { operation_idempotencyKey: { operation, idempotencyKey: key } },
            });
            if (previous) {
              if (previous.requestHash !== requestHash)
                throw new AppError(
                  409,
                  'IDEMPOTENCY_KEY_CONFLICT',
                  'This key was already used with different data.',
                );
              return previous.responsePayload as unknown as MutationReceipt;
            }
            const result = await run(tx);
            await tx.idempotencyRequest.create({
              data: {
                operation,
                idempotencyKey: key,
                requestHash,
                responseStatus: status,
                responsePayload: { ...result },
              },
            });
            return result;
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
            timeout: 8000,
            maxWait: 5000,
          },
        );
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === 'P2034' ||
            (error.code === 'P2010' && ['40001', '40P01'].includes(String(error.meta?.code)))) &&
          attempt < 2
        )
          continue;
        throw error;
      }
    }
  }
}
