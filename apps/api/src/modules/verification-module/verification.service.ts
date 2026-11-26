import { createHmac, randomInt, randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { inject, injectable } from 'inversify';
import { CommonTypes, VerificationTypes } from '../common-module/types';
import { AppError, requireFeature } from '../common-module/errors';
import { context } from '../common-module/context';
import type { Config } from '../../config/config';
import type { Tx } from '../common-module/base';
import { consumeLimit, type RedisConnection } from '../common-module/rate-limit';
import type { SmsProviderInterface } from './sms.provider';
export interface VerificationInterface {
  send(mobile: string): ReturnType<VerificationService['send']>;
  resend(id: string): ReturnType<VerificationService['resend']>;
  verify(id: string, otp: string): ReturnType<VerificationService['verify']>;
  inspect(id: string): ReturnType<VerificationService['inspect']>;
  consume(tx: Tx, proof: string, mobile: string): Promise<string>;
}
@injectable()
export class VerificationService implements VerificationInterface {
  constructor(
    @inject(CommonTypes.prisma) private readonly prisma: PrismaClient,
    @inject(CommonTypes.config) private readonly config: Config,
    @inject(CommonTypes.redis) private readonly redis: RedisConnection,
    @inject(VerificationTypes.sms) private readonly sms: SmsProviderInterface,
  ) {}
  digest(value: string) {
    return createHmac('sha256', this.config.OTP_SECRET).update(value).digest('hex');
  }
  private async sendLimits(mobile: string) {
    const key = this.digest(mobile);
    await Promise.all([
      consumeLimit(this.redis, `otp-send15:${key}`, this.config.OTP_SEND_15_LIMIT, 900),
      consumeLimit(this.redis, `otp-send24:${key}`, this.config.OTP_SEND_24_LIMIT, 86400),
    ]);
  }
  async send(mobile: string) {
    requireFeature(this.config.capabilities.mobileVerification);
    await this.sendLimits(mobile);
    const otp = String(randomInt(100000, 1000000));
    const challenge = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`mobile:${mobile}`},0))`;
      const latest = await tx.mobileVerification.findFirst({
        where: { normalizedMobileNumber: mobile },
        orderBy: { createdAtUtc: 'desc' },
      });
      if (latest && Date.now() - latest.lastSentAtUtc.getTime() < 30000)
        throw new AppError(429, 'OTP_COOLDOWN', 'Wait 30 seconds before requesting another code.', {
          retryAfter: 30,
        });
      return tx.mobileVerification.create({
        data: {
          normalizedMobileNumber: mobile,
          otpDigest: this.digest(`otp:${otp}`),
          expiresAtUtc: new Date(Date.now() + 300000),
          anonymousSessionId: context().sessionId,
        },
      });
    });
    await this.sms.send(challenge.id, mobile, otp);
    return {
      challengeId: challenge.id,
      expiresAtUtc: challenge.expiresAtUtc,
      resendAfterSeconds: 30,
      delivery: 'SIMULATED_SMS',
    };
  }
  async resend(id: string) {
    requireFeature(this.config.capabilities.mobileVerification);
    const challenge = await this.prisma.mobileVerification.findFirst({
      where: { id, anonymousSessionId: context().sessionId },
    });
    if (!challenge)
      throw new AppError(404, 'VERIFICATION_NOT_FOUND', 'Verification challenge not found.');
    await this.sendLimits(challenge.normalizedMobileNumber);
    let otp = String(randomInt(100000, 1000000));
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "mobileVerification" WHERE id=${id}::uuid FOR UPDATE`;
      const c = await tx.mobileVerification.findUniqueOrThrow({ where: { id } });
      if (c.status !== 'PENDING' || c.attemptCount >= 5)
        throw new AppError(409, 'OTP_ATTEMPTS_EXCEEDED', 'This challenge is no longer available.');
      if (c.resendCount >= 2)
        throw new AppError(429, 'OTP_RESEND_LIMIT', 'A challenge supports at most two resends.');
      if (Date.now() - c.lastSentAtUtc.getTime() < 30000)
        throw new AppError(429, 'OTP_COOLDOWN', 'Wait 30 seconds before resending.', {
          retryAfter: 30,
        });
      while (this.digest(`otp:${otp}`) === c.otpDigest) otp = String(randomInt(100000, 1000000));
      await tx.mobileVerification.update({
        where: { id },
        data: {
          resendCount: { increment: 1 },
          otpDigest: this.digest(`otp:${otp}`),
          lastSentAtUtc: new Date(),
          expiresAtUtc: new Date(Date.now() + 300000),
        },
      });
    });
    await this.sms.send(id, challenge.normalizedMobileNumber, otp);
    return { challengeId: id, resendAfterSeconds: 30, delivery: 'SIMULATED_SMS' };
  }
  async verify(id: string, otp: string) {
    requireFeature(this.config.capabilities.mobileVerification);
    const c = await this.prisma.mobileVerification.findFirst({
      where: { id, anonymousSessionId: context().sessionId },
    });
    if (!c) throw new AppError(404, 'VERIFICATION_NOT_FOUND', 'Verification challenge not found.');
    await consumeLimit(
      this.redis,
      `otp-verify:${this.digest(c.normalizedMobileNumber)}`,
      this.config.OTP_VERIFY_LIMIT,
      900,
    );
    const proof = randomBytes(32).toString('hex');
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "mobileVerification" WHERE id=${id}::uuid FOR UPDATE`;
      const current = await tx.mobileVerification.findUniqueOrThrow({ where: { id } });
      if (current.attemptCount >= 5 || current.status === 'LOCKED')
        return new AppError(409, 'OTP_ATTEMPTS_EXCEEDED', 'Maximum verification attempts reached.');
      if (current.status !== 'PENDING')
        return new AppError(409, 'INVALID_OTP', 'This challenge has already been used.');
      if (current.expiresAtUtc.getTime() <= Date.now())
        return new AppError(409, 'OTP_EXPIRED', 'The code has expired.');
      if (current.otpDigest !== this.digest(`otp:${otp}`)) {
        await tx.mobileVerification.update({
          where: { id },
          data: {
            attemptCount: { increment: 1 },
            ...(current.attemptCount >= 4 ? { status: 'LOCKED' } : {}),
          },
        });
        return new AppError(
          400,
          current.attemptCount >= 4 ? 'OTP_ATTEMPTS_EXCEEDED' : 'INVALID_OTP',
          'The code is incorrect.',
        );
      }
      await tx.mobileVerification.update({
        where: { id },
        data: {
          status: 'VERIFIED',
          proofDigest: this.digest(`proof:${proof}`),
          verifiedAtUtc: new Date(),
          expiresAtUtc: new Date(Date.now() + 300000),
        },
      });
      return {
        verificationProof: proof,
        mobileNumber: current.normalizedMobileNumber,
        expiresInSeconds: 300,
      };
    });
    if (result instanceof AppError) throw result;
    return result;
  }
  async consume(tx: Tx, proof: string, mobile: string) {
    const changed = await tx.mobileVerification.updateMany({
      where: {
        proofDigest: this.digest(`proof:${proof}`),
        normalizedMobileNumber: mobile,
        anonymousSessionId: context().sessionId,
        status: 'VERIFIED',
        expiresAtUtc: { gt: new Date() },
      },
      data: { status: 'CONSUMED', consumedAtUtc: new Date() },
    });
    if (changed.count !== 1)
      throw new AppError(
        409,
        'VERIFICATION_REQUIRED',
        'Verify this customer mobile number in this browser session.',
      );
    return mobile;
  }
  async inspect(id: string) {
    requireFeature(
      this.config.capabilities.mockInspection && this.config.NODE_ENV !== 'production',
    );
    const c = await this.prisma.mobileVerification.findFirst({
      where: { id, anonymousSessionId: context().sessionId },
    });
    if (!c || !/^\+9190000000\d{2}$/.test(c.normalizedMobileNumber))
      throw new AppError(
        404,
        'VERIFICATION_NOT_FOUND',
        'Inspection is available only for synthetic +919000000000–99 numbers.',
      );
    const code = this.sms.inspect(id);
    if (!code) throw new AppError(409, 'OTP_EXPIRED', 'No simulated delivery is available.');
    return { code, label: 'Development-only simulated delivery. No SMS was sent.' };
  }
}
