import { inject } from 'inversify';
import { controller, httpGet, httpPost, request, response } from 'inversify-express-utils';
import type { Request, Response, RequestHandler } from 'express';
import multer from 'multer';
import { Type } from 'class-transformer';
import { IsIn, IsInt, Min, Max } from 'class-validator';
import type { EvidenceType } from '@prisma/client';
import { BaseController } from '../common-module/base';
import { EvidenceTypes, CommonTypes } from '../common-module/types';
import type { EvidenceInterface } from './evidence.service';
import { consumeLimit, type RedisConnection } from '../common-module/rate-limit';
import { context } from '../common-module/context';
import { BaseMiddleware } from 'inversify-express-utils';
import { injectable } from 'inversify';
import type { Config } from '../../config/config';
import { AppError } from '../common-module/errors';
class UploadPayload {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) expectedVersion!: number;
  @IsIn(['PACKING_PROOF', 'DELIVERY_PROOF']) evidenceType!: EvidenceType;
}
@injectable()
export class UploadLimit extends BaseMiddleware {
  constructor(
    @inject(CommonTypes.redis) private readonly redis: RedisConnection,
    @inject(CommonTypes.config) private readonly config: Config,
  ) {
    super();
  }
  handler: RequestHandler = async (_req, _res, next) => {
    try {
      await consumeLimit(this.redis, `upload:${context().sessionId}`, this.config.UPLOAD_LIMIT, 60);
      next();
    } catch (e) {
      next(e);
    }
  };
}
const parseUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 2, parts: 3 },
}).single('file');
const upload: RequestHandler = (req, res, next) => {
  parseUpload(req, res, (error: unknown) => {
    if (error && !(error instanceof multer.MulterError))
      return next(new AppError(400, 'INVALID_EVIDENCE', 'The multipart upload is malformed.'));
    next(error);
  });
};
@controller('/api/orders/:id/evidence')
export class EvidenceController extends BaseController {
  constructor(@inject(EvidenceTypes.service) private readonly service: EvidenceInterface) {
    super();
  }
  @httpPost('/', UploadLimit, upload) async upload(
    @request() req: Request,
    @response() res: Response,
  ) {
    const p = this.payload(req.body, UploadPayload);
    return res
      .status(201)
      .json(
        await this.service.upload(
          this.uuid(req.params.id!),
          p.expectedVersion,
          p.evidenceType,
          req.file,
        ),
      );
  }
  @httpGet('/') list(@request() req: Request) {
    return this.service.list(this.uuid(req.params.id!));
  }
  @httpGet('/:evidenceId') async file(@request() req: Request, @response() res: Response) {
    const bytes = await this.service.file(
      this.uuid(req.params.id!),
      this.uuid(req.params.evidenceId!),
    );
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(bytes);
  }
}
