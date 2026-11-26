import { injectable } from 'inversify';
export interface SmsProviderInterface {
  send(challengeId: string, mobile: string, otp: string): Promise<void>;
  inspect(challengeId: string): string | undefined;
}
@injectable()
export class MockSmsProvider implements SmsProviderInterface {
  private readonly messages = new Map<string, { otp: string; expires: number }>();
  async send(challengeId: string, _mobile: string, otp: string) {
    for (const [id, m] of this.messages) if (m.expires < Date.now()) this.messages.delete(id);
    this.messages.set(challengeId, { otp, expires: Date.now() + 300000 });
  }
  inspect(challengeId: string) {
    const m = this.messages.get(challengeId);
    return m && m.expires > Date.now() ? m.otp : undefined;
  }
}
