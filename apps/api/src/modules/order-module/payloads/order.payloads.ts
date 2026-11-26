import { Type } from 'class-transformer';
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
export class ItemPayload {
  @IsUUID() productId!: string;
  @IsInt() @Min(1) @Max(999) quantity!: number;
}
export class AddressPayload {
  @IsString() @Length(3, 200) addressLine1!: string;
  @IsOptional() @IsString() @Length(0, 200) addressLine2?: string;
  @IsOptional() @IsString() @Length(0, 120) landmark?: string;
  @IsString() @Length(2, 80) city!: string;
  @IsString() @Length(2, 80) state!: string;
  @IsString() @Matches(/^[A-Za-z0-9 -]{3,16}$/) postalCode!: string;
  @IsString() @Length(2, 80) country!: string;
}
export class CreateOrderPayload {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ItemPayload)
  items!: ItemPayload[];
  @IsOptional() @IsString() @Length(32, 128) verificationProof?: string;
  @IsOptional() @IsString() @Length(2, 120) customerName?: string;
  @IsOptional() @IsString() @Matches(/^\+[1-9]\d{7,14}$/) mobileNumber?: string;
  @IsOptional() @ValidateNested() @Type(() => AddressPayload) deliveryAddress?: AddressPayload;
}
export class VersionPayload {
  @IsInt() @Min(1) expectedVersion!: number;
}
export class CancelOrderPayload extends VersionPayload {
  @IsOptional() @IsString() @Length(3, 500) reason?: string;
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
  @IsString() @Length(3, 500) reason!: string;
  @IsOptional() @IsBoolean() repacked?: boolean;
}
export class ListOrdersPayload {
  @IsOptional() @IsString() @Length(0, 40) search?: string;
  @IsOptional() @IsEnum(OrderStatus) status?: OrderStatus;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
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
