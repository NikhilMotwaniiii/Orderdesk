import { Suspense } from 'react';
import { Inventory } from '@/features/inventory/inventory';
import { Loading } from '@/components/common/feedback';
export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <Inventory />
    </Suspense>
  );
}
