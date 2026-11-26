export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
export function requireFeature(enabled: boolean) {
  if (!enabled)
    throw new AppError(
      409,
      'FEATURE_DISABLED',
      'This capability is disabled by the server configuration.',
    );
}
