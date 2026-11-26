'use client';
import { AlertCircle, LoaderCircle, PackageSearch, RefreshCw, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ApiError, validationMessages } from '@/lib/api-client';
export function ErrorPanel({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div className="notice notice-error" role="alert">
      <AlertCircle size={19} />
      <div>
        <strong>
          {error instanceof ApiError && error.code === 'ORDER_VERSION_CONFLICT'
            ? 'Order updated elsewhere'
            : error instanceof ApiError && error.status === 0
              ? 'Response not confirmed'
              : 'Something needs your attention'}
        </strong>
        <p>{error.message}</p>
        {validationMessages(error).length > 0 && (
          <ul>
            {validationMessages(error).map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}
        {error instanceof ApiError && error.requestId && (
          <small>Request {error.requestId.slice(0, 8)}</small>
        )}
        {retry && (
          <Button variant="outline" size="sm" onClick={retry}>
            <RefreshCw size={14} />
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" size={23} />
      <span>Loading the latest data…</span>
    </div>
  );
}
export function Empty({
  title = 'No orders here yet',
  description = 'Create an order to get things moving.',
  children,
}: {
  title?: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <PackageSearch size={26} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}
export function Success({ children }: { children: React.ReactNode }) {
  return (
    <div className="notice notice-success" role="status">
      <CheckCircle2 size={19} />
      <div>{children}</div>
    </div>
  );
}
