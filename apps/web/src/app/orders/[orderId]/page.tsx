import { OrderDetailScreen } from '@/features/orders/order-detail';
export default async function Page({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  return <OrderDetailScreen id={orderId} />;
}
