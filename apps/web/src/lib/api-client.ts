export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, unknown>,
    public requestId?: string,
  ) {
    super(message);
  }
}
export async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${url}`, {
      ...options,
      credentials: 'same-origin',
      headers: {
        ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...options.headers,
      },
      signal: options.signal ?? AbortSignal.timeout(20000),
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_OUTCOME_UNKNOWN',
      'The server response could not be confirmed. Your selections are safe. Retry this same action to check its outcome.',
    );
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      0,
      'NETWORK_OUTCOME_UNKNOWN',
      'The server response could not be read. Retry this same action to confirm its outcome.',
    );
  }
  if (!response.ok)
    throw new ApiError(
      response.status,
      data.error?.code ?? 'REQUEST_FAILED',
      data.error?.message ?? 'The request could not be completed.',
      data.error?.details,
      data.requestId,
    );
  return data as T;
}
export function mutate<T>(url: string, method: string, payload: unknown, key: string) {
  return api<T>(url, {
    method,
    body: JSON.stringify(payload),
    headers: { 'Idempotency-Key': key },
  });
}
