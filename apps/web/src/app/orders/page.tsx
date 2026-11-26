import { Suspense } from 'react';
import { OrderList } from '@/features/orders/order-list';
import { Loading } from '@/components/common/feedback';
export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <OrderList />
    </Suspense>
  );
}
