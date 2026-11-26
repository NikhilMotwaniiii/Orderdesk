import { Check, Package, Truck, Clock3, X, AlertTriangle } from 'lucide-react';
import type { OrderStatus } from '@orderdesk/contracts';
import { statusLabel } from '@/lib/utils';
const icons = { PLACED: Clock3, PACKED: Package, SHIPPED: Truck, DELIVERED: Check, CANCELLED: X };
export function StatusIndicator({ status }: { status: OrderStatus }) {
  const Icon = icons[status];
  return (
    <span className={`status status-${status.toLowerCase()}`}>
      <Icon size={13} />
      {statusLabel(status)}
    </span>
  );
}
export function StockIndicator({ stock }: { stock: number }) {
  return (
    <span
      className={`stock ${stock === 0 ? 'stock-out' : stock <= 5 ? 'stock-low' : 'stock-good'}`}
    >
      {stock <= 5 ? <AlertTriangle size={13} /> : <span className="stock-dot" />}
      {stock === 0 ? 'Out of stock' : stock <= 5 ? 'Low stock' : 'In stock'}
    </span>
  );
}
