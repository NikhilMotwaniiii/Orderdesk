import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { OrderStatus } from '@prisma/client';
import type { MutationReceipt } from '@orderdesk/contracts';
const Trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));
export class ItemPayload {
  @IsUUID() productId!: string;
  @IsInt() @Min(1) @Max(999) quantity!: number;
}
export class AddressPayload {
  @Trim() @IsString() @Length(3, 200) addressLine1!: string;
  @IsOptional() @Trim() @IsString() @Length(0, 200) addressLine2?: string;
  @IsOptional() @Trim() @IsString() @Length(0, 120) landmark?: string;
  @Trim() @IsString() @Length(2, 80) city!: string;
  @Trim() @IsString() @Length(2, 80) state!: string;
  @Trim() @IsString() @Matches(/^(?=.*[A-Za-z0-9])[A-Za-z0-9 -]{3,16}$/) postalCode!: string;
  @Trim() @IsString() @Length(2, 80) country!: string;
}
export class CreateOrderPayload {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ItemPayload)
  items!: ItemPayload[];
  @IsOptional() @Trim() @IsString() @Length(32, 128) verificationProof?: string;
  @IsOptional() @Trim() @IsString() @Length(2, 120) customerName?: string;
  @IsOptional() @IsString() @Matches(/^\+[1-9]\d{7,14}$/) mobileNumber?: string;
  @IsOptional() @ValidateNested() @Type(() => AddressPayload) deliveryAddress?: AddressPayload;
}
export class VersionPayload {
  @IsInt() @Min(1) @Max(2147483647) expectedVersion!: number;
}
export class CancelOrderPayload extends VersionPayload {
  @IsOptional() @Trim() @IsString() @Length(3, 500) reason?: string;
}
export class StatusPayload extends CancelOrderPayload {
  @IsEnum(OrderStatus) status!: OrderStatus;
  @IsOptional() @IsArray() @ArrayMaxSize(3) @IsUUID('all', { each: true }) evidenceIds?: string[];
}
export class ReducedItemPayload {
  @IsUUID() productId!: string;
  @IsInt() @Min(0) @Max(999) quantity!: number;
}
export class ModifyOrderPayload extends VersionPayload {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ReducedItemPayload)
  items!: ReducedItemPayload[];
  @Trim() @IsString() @Length(3, 500) reason!: string;
  @IsOptional() @IsBoolean() repacked?: boolean;
}
export class ListOrdersPayload {
  @IsOptional() @Trim() @IsString() @Length(0, 40) search?: string;
  @IsOptional() @IsEnum(OrderStatus) status?: OrderStatus;
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}(?:T.*)?$/)
  from?: string;
  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}(?:T.*)?$/) to?: string;
  @IsIn(['createdAtUtc', 'statusChangedAtUtc']) dateField = 'createdAtUtc';
  @IsIn(['createdAtUtc', 'statusChangedAtUtc', 'totalAmountInMinorUnits']) sort = 'createdAtUtc';
  @IsIn(['asc', 'desc']) direction: 'asc' | 'desc' = 'desc';
  @Type(() => Number) @IsInt() @Min(1) @Max(1000) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize = 15;
}
export class MutationReceiptPayload implements MutationReceipt {
  id: string;
  orderReference: string;
  status: OrderStatus;
  version: number;
  constructor(order: MutationReceipt) {
    this.id = order.id;
    this.orderReference = order.orderReference;
    this.status = order.status;
    this.version = order.version;
  }
}
