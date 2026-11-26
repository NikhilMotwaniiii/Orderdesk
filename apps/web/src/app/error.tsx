'use client';
import { ErrorPanel } from '@/components/common/feedback';
export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return <ErrorPanel error={error} retry={reset} />;
}
