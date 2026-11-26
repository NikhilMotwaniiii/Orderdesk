import { ProductDetail } from '@/features/inventory/inventory';
export default async function Page({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  return <ProductDetail id={productId} />;
}
