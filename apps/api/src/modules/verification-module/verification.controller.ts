import { inject } from 'inversify';
import { controller, httpGet, httpPost, request } from 'inversify-express-utils';
import type { Request } from 'express';
import { IsString, IsUUID, Matches } from 'class-validator';
import { BaseController } from '../common-module/base';
import { VerificationTypes } from '../common-module/types';
import type { VerificationInterface } from './verification.service';
class SendPayload {
  @IsString() @Matches(/^\+[1-9]\d{7,14}$/) mobileNumber!: string;
}
class ChallengePayload {
  @IsUUID() challengeId!: string;
}
class VerifyPayload extends ChallengePayload {
  @IsString() @Matches(/^\d{6}$/) code!: string;
}
@controller('/api/verifications/mobile')
export class VerificationController extends BaseController {
  constructor(@inject(VerificationTypes.service) private readonly service: VerificationInterface) {
    super();
  }
  @httpPost('/send') send(@request() req: Request) {
    return this.service.send(this.payload(req.body, SendPayload).mobileNumber);
  }
  @httpPost('/resend') resend(@request() req: Request) {
    return this.service.resend(this.payload(req.body, ChallengePayload).challengeId);
  }
  @httpPost('/verify') verify(@request() req: Request) {
    const p = this.payload(req.body, VerifyPayload);
    return this.service.verify(p.challengeId, p.code);
  }
  @httpGet('/:id/mock-delivery') inspect(@request() req: Request) {
    return this.service.inspect(this.uuid(req.params.id!));
  }
}
