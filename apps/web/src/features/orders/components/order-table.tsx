import Link from 'next/link';
import { MoreHorizontal, PackageCheck } from 'lucide-react';
import type { OrderSummary } from '@orderdesk/contracts';
import { StatusIndicator } from '@/components/common/indicators';
import { Empty } from '@/components/common/feedback';
import { money, timestamp } from '@/lib/utils';
export function OrderTable({
  orders,
  compact = false,
}: {
  orders: OrderSummary[];
  compact?: boolean;
}) {
  if (!orders.length)
    return (
      <Empty
        title="No matching orders"
        description="Orders will appear here as soon as they are placed."
      />
    );
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th>Order reference</th>
            <th>Products</th>
            <th>Total</th>
            <th>Status</th>
            <th>Created</th>
            {!compact && <th>Last status change</th>}
            <th>
              <span className="sr-only">Open order</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td>
                <Link className="order-reference" href={`/orders/${o.id}`}>
                  <span className="table-order-icon">
                    <PackageCheck size={15} />
                  </span>
                  {o.orderReference}
                </Link>
                {o.customerNameSnapshot && (
                  <span className="cell-secondary">
                    {o.customerNameSnapshot} · {o.customerMobileMasked}
                  </span>
                )}
              </td>
              <td>
                <strong className="normal-weight">
                  {o.distinctProducts} {o.distinctProducts === 1 ? 'product' : 'products'}
                </strong>
                <span className="cell-secondary">
                  {o.totalQuantity} {o.totalQuantity === 1 ? 'unit' : 'units'}
                </span>
              </td>
              <td className="money-cell">
                {money(o.totalAmountInMinorUnits)}
                {o.status === 'CANCELLED' && (
                  <span className="cell-secondary">Historical value</span>
                )}
              </td>
              <td>
                <StatusIndicator status={o.status} />
              </td>
              <td className="date-cell">{timestamp(o.createdAtUtc)}</td>
              {!compact && <td className="date-cell">{timestamp(o.statusChangedAtUtc)}</td>}
              <td>
                <Link
                  className="button button-ghost button-icon"
                  aria-label={`View ${o.orderReference}`}
                  href={`/orders/${o.id}`}
                >
                  <MoreHorizontal size={19} />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
