import { createHash, randomUUID } from 'node:crypto';
import { inject, injectable } from 'inversify';
import { PrismaClient, type EvidenceType } from '@prisma/client';
import sharp from 'sharp';
import { CommonTypes, EvidenceTypes } from '../common-module/types';
import { AppError, requireFeature } from '../common-module/errors';
import type { Config } from '../../config/config';
import type { StorageProviderInterface } from './storage.provider';
import { context } from '../common-module/context';
export interface EvidenceInterface {
  upload(
    id: string,
    version: number,
    type: EvidenceType,
    file?: Express.Multer.File,
  ): ReturnType<EvidenceService['upload']>;
  list(id: string): ReturnType<EvidenceService['list']>;
  file(id: string, evidenceId: string): Promise<Buffer>;
  cleanup(): Promise<void>;
}
@injectable()
export class EvidenceService implements EvidenceInterface {
  constructor(
    @inject(CommonTypes.prisma) private readonly prisma: PrismaClient,
    @inject(CommonTypes.config) private readonly config: Config,
    @inject(EvidenceTypes.storage) private readonly storage: StorageProviderInterface,
  ) {}
  private enabled(type: EvidenceType) {
    requireFeature(
      type === 'PACKING_PROOF'
        ? this.config.capabilities.packingEvidence
        : this.config.capabilities.deliveryEvidence,
    );
  }
  async upload(id: string, version: number, type: EvidenceType, file?: Express.Multer.File) {
    this.enabled(type);
    if (!file || file.size > 5 * 1024 * 1024)
      throw new AppError(400, 'INVALID_EVIDENCE', 'Choose a JPEG, PNG or WebP image up to 5 MB.');
    const order = await this.prisma.order.findUnique({
      where: { id },
      select: { version: true, status: true },
    });
    if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    if (order.version !== version)
      throw new AppError(
        409,
        'ORDER_VERSION_CONFLICT',
        'This order has changed. Refresh before uploading.',
      );
    if (
      (type === 'PACKING_PROOF' && order.status !== 'PLACED') ||
      (type === 'DELIVERY_PROOF' && order.status !== 'SHIPPED')
    )
      throw new AppError(
        409,
        'INVALID_STATUS_TRANSITION',
        'Evidence cannot be staged for this status.',
      );
    let buffer: Buffer;
    try {
      const image = sharp(file.buffer, { limitInputPixels: 20_000_000, failOn: 'error' });
      const meta = await image.metadata();
      if (!['jpeg', 'png', 'webp'].includes(meta.format ?? '') || (meta.pages ?? 1) > 1)
        throw new Error('Unsupported image');
      buffer = await image
        .rotate()
        .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw new AppError(
        415,
        'INVALID_EVIDENCE',
        'This file could not be decoded as a supported, non-animated image.',
      );
    }
    const key = `${randomUUID()}.webp`;
    await this.storage.put(key, buffer);
    try {
      const record = await this.prisma.orderEvidence.create({
        data: {
          orderId: id,
          orderVersion: version,
          evidenceType: type,
          storageKey: key,
          mimeType: 'image/webp',
          fileSize: buffer.length,
          checksum: createHash('sha256').update(buffer).digest('hex'),
          anonymousSessionId: context().sessionId,
        },
      });
      return {
        id: record.id,
        url: `/api/orders/${id}/evidence/${record.id}`,
        orderVersion: version,
      };
    } catch (error) {
      await this.storage.remove(key);
      throw error;
    }
  }
  async list(id: string) {
    requireFeature(
      this.config.capabilities.packingEvidence || this.config.capabilities.deliveryEvidence,
    );
    if (!(await this.prisma.order.findUnique({ where: { id }, select: { id: true } })))
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    return this.prisma.orderEvidence.findMany({
      where: {
        orderId: id,
        OR: [
          { orderStatusHistoryId: { not: null } },
          {
            anonymousSessionId: context().sessionId,
            createdAtUtc: { gt: new Date(Date.now() - 3600000) },
          },
        ],
      },
      select: {
        id: true,
        orderVersion: true,
        evidenceType: true,
        orderStatusHistoryId: true,
        createdAtUtc: true,
      },
    });
  }
  async file(id: string, evidenceId: string) {
    const e = await this.prisma.orderEvidence.findFirst({
      where: {
        id: evidenceId,
        orderId: id,
        OR: [
          { orderStatusHistoryId: { not: null } },
          {
            anonymousSessionId: context().sessionId,
            createdAtUtc: { gt: new Date(Date.now() - 3600000) },
          },
        ],
      },
    });
    if (!e) throw new AppError(404, 'EVIDENCE_NOT_FOUND', 'Evidence not found.');
    this.enabled(e.evidenceType);
    try {
      return await this.storage.get(e.storageKey);
    } catch {
      throw new AppError(
        503,
        'EVIDENCE_UNAVAILABLE',
        'The evidence file is temporarily unavailable.',
      );
    }
  }
  async cleanup() {
    // The one-hour window also protects in-flight writes. Filesystem and DB commits are separate.
    const before = new Date(Date.now() - 3600000);
    const stale = await this.prisma.orderEvidence.findMany({
      where: { orderStatusHistoryId: null, createdAtUtc: { lt: before } },
      select: { id: true, storageKey: true },
    });
    for (const row of stale) {
      await this.prisma.orderEvidence.deleteMany({
        where: { id: row.id, orderStatusHistoryId: null },
      });
    }
    for (const key of await this.storage.expiredKeys(before)) {
      if (
        !(await this.prisma.orderEvidence.findUnique({
          where: { storageKey: key },
          select: { id: true },
        }))
      )
        await this.storage.remove(key);
    }
  }
}
