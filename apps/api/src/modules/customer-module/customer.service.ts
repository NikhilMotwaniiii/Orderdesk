import { inject, injectable } from 'inversify';
import { CommonTypes, VerificationTypes } from '../common-module/types';
import type { Config } from '../../config/config';
import type { Tx } from '../common-module/base';
import type { CreateOrderPayload } from '../order-module/payloads/order.payloads';
import { AppError, requireFeature } from '../common-module/errors';
import type { VerificationInterface } from '../verification-module/verification.service';
import type { Prisma } from '@prisma/client';
export interface CustomerServiceInterface {
  forOrder(
    tx: Tx,
    p: CreateOrderPayload,
  ): Promise<
    Pick<
      Prisma.orderUncheckedCreateInput,
      'customerId' | 'customerNameSnapshot' | 'customerMobileSnapshot' | 'deliveryAddressSnapshot'
    >
  >;
}
@injectable()
export class CustomerService implements CustomerServiceInterface {
  constructor(
    @inject(CommonTypes.config) private readonly config: Config,
    @inject(VerificationTypes.service) private readonly verification: VerificationInterface,
  ) {}
  async forOrder(tx: Tx, p: CreateOrderPayload) {
    const f = this.config.capabilities;
    if (p.deliveryAddress) requireFeature(f.deliveryDetails);
    if (!f.mobileVerification) {
      if (p.verificationProof || p.mobileNumber || p.customerName) requireFeature(false);
      return {};
    }
    if (!p.verificationProof || !p.mobileNumber || !p.customerName)
      throw new AppError(
        409,
        'VERIFICATION_REQUIRED',
        'Verify a mobile number and provide the customer name.',
      );
    if (f.deliveryDetails && !p.deliveryAddress)
      throw new AppError(400, 'VALIDATION_ERROR', 'Delivery details are required.');
    const mobile = await this.verification.consume(tx, p.verificationProof, p.mobileNumber);
    const customer = await tx.customer.upsert({
      where: { normalizedMobileNumber: mobile },
      create: {
        normalizedMobileNumber: mobile,
        fullName: p.customerName,
        mobileVerifiedAtUtc: new Date(),
      },
      update: { fullName: p.customerName, mobileVerifiedAtUtc: new Date() },
    });
    if (p.deliveryAddress)
      await tx.customerAddress.create({ data: { customerId: customer.id, ...p.deliveryAddress } });
    return {
      customerId: customer.id,
      customerNameSnapshot: p.customerName,
      customerMobileSnapshot: mobile,
      ...(p.deliveryAddress ? { deliveryAddressSnapshot: { ...p.deliveryAddress } } : {}),
    };
  }
}
