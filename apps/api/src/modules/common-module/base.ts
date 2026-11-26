import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validateSync, type ValidationError } from 'class-validator';
import { injectable, inject } from 'inversify';
import { PrismaClient, type Prisma } from '@prisma/client';
import { isUUID } from 'class-validator';
import { AppError } from './errors';
import { CommonTypes } from './types';
export type Tx = Prisma.TransactionClient;
function validationFields(
  errors: ValidationError[],
  prefix = '',
): { field: string; messages: string[] }[] {
  return errors.flatMap((error) => {
    const field = prefix ? `${prefix}.${error.property}` : error.property;
    return [
      ...(error.constraints ? [{ field, messages: Object.values(error.constraints) }] : []),
      ...validationFields(error.children ?? [], field),
    ];
  });
}
@injectable()
export class BaseController {
  protected payload<T extends object>(value: unknown, ctor: ClassConstructor<T>): T {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new AppError(400, 'VALIDATION_ERROR', 'The request must be an object.');
    const payload = plainToInstance(ctor, value);
    const errors = validateSync(payload, {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
    });
    if (errors.length)
      throw new AppError(400, 'VALIDATION_ERROR', 'Check the submitted fields.', {
        fields: validationFields(errors),
      });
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
