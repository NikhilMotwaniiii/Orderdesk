import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
export const requestContext = new AsyncLocalStorage<{ requestId: string; sessionId: string }>();
export const context = () =>
  requestContext.getStore() ?? {
    requestId: randomUUID(),
    sessionId: '00000000-0000-4000-8000-000000000000',
  };
