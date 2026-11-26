import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validateSync } from 'class-validator';
import { injectable, inject } from 'inversify';
import { PrismaClient, type Prisma } from '@prisma/client';
import { isUUID } from 'class-validator';
import { AppError } from './errors';
import { CommonTypes } from './types';
export type Tx = Prisma.TransactionClient;
@injectable()
export class BaseController {
  protected payload<T extends object>(value: unknown, ctor: ClassConstructor<T>): T {
    const payload = plainToInstance(ctor, value);
    const errors = validateSync(payload, {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
    });
    if (errors.length)
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Check the submitted fields.',
        errors.map((e) => ({
          field: e.property,
          constraints: e.constraints,
          children: e.children?.map((c) => ({ field: c.property, constraints: c.constraints })),
        })),
      );
    return payload;
  }
  protected uuid(id: string) {
    if (!isUUID(id)) throw new AppError(400, 'VALIDATION_ERROR', 'A valid UUID is required.');
    return id.toLowerCase();
  }
}
@injectable()
export class BaseRepository {
  constructor(@inject(CommonTypes.prisma) protected readonly prisma: PrismaClient) {}
}
