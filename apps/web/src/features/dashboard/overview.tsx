'use client';
import Link from 'next/link';
import {
  PackageCheck,
  Truck,
  Clock3,
  CheckCircle2,
  RefreshCw,
  Boxes,
  ChevronRight,
  CalendarDays,
} from 'lucide-react';
import { useCapabilities, useDashboard } from '@/hooks/use-console';
import { NewOrderLink } from '@/components/layout/app-shell';
import { ErrorPanel, Loading, Empty } from '@/components/common/feedback';
import { StockIndicator } from '@/components/common/indicators';
import { OrderTable } from '@/features/orders/components/order-table';
import { Button } from '@/components/ui/button';
import { money, timestamp } from '@/lib/utils';
export function Overview() {
  const query = useDashboard();
  const { data: config } = useCapabilities();
  if (query.isPending) return <Loading />;
  if (query.error) return <ErrorPanel error={query.error} retry={() => query.refetch()} />;
  const d = query.data;
  const metrics = [
    {
      status: 'PLACED',
      label: 'Awaiting packing',
      value: d.counts.PLACED,
      icon: Clock3,
      note: 'Ready for the packing team',
      color: 'blue',
    },
    {
      status: 'PACKED',
      label: 'Ready to dispatch',
      value: d.counts.PACKED,
      icon: PackageCheck,
      note: 'Packed and ready to go',
      color: 'amber',
    },
    {
      status: 'SHIPPED',
      label: config?.deliveredStatus ? 'In transit' : 'Shipped orders',
      value: d.counts.SHIPPED,
      icon: Truck,
      note: config?.deliveredStatus ? 'On the way to customers' : 'Fulfilment completed',
      color: 'teal',
    },
    {
      status: config?.deliveredStatus ? 'DELIVERED' : 'CANCELLED',
      label: config?.deliveredStatus ? 'Delivered' : 'Cancelled orders',
      value: config?.deliveredStatus ? d.counts.DELIVERED : d.counts.CANCELLED,
      icon: CheckCircle2,
      note: config?.deliveredStatus ? 'Delivery confirmed' : 'Stock released to inventory',
      color: 'neutral',
    },
  ];
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">YOUR OPERATIONS, AT A GLANCE</p>
          <h1>Operations overview</h1>
          <p>Keep orders moving. Keep inventory in check.</p>
        </div>
        <NewOrderLink />
      </div>
      <div className="scope-row">
        <span>
          <CalendarDays size={15} />
          {d.scope}
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => query.refetch()}
          disabled={query.isFetching}
        >
          <RefreshCw size={14} className={query.isFetching ? 'spin' : ''} />
          Refresh
        </Button>
      </div>
      <div className="metric-grid">
        {metrics.map((m) => (
          <Link key={m.status} className="metric" href={`/orders?status=${m.status}`}>
            <div className="metric-top">
              <span>{m.label}</span>
              <span className={`metric-icon ${m.color}`}>
                <m.icon size={19} />
              </span>
            </div>
            <strong className="metric-number">{m.value.toString().padStart(2, '0')}</strong>
            <p>{m.note}</p>
          </Link>
        ))}
      </div>
      <div className="overview-grid">
        <section className="panel recent-panel">
          <div className="panel-heading">
            <div>
              <h2>Recent orders</h2>
              <p>The latest orders across your workspace.</p>
            </div>
            <Link className="text-link" href="/orders">
              View all orders
              <ChevronRight size={15} />
            </Link>
          </div>
          <OrderTable orders={d.recent} compact />
        </section>
        <section className="panel stock-panel">
          <div className="panel-heading">
            <div>
              <h2>Inventory watch</h2>
              <p>{d.lowStock.length} products need attention</p>
            </div>
            <Boxes size={19} />
          </div>
          <div className="inventory-watch">
            {d.lowStock.map((p) => (
              <Link href={`/inventory/${p.id}`} key={p.id}>
                <span className="mini-product">
                  <Boxes size={18} />
                </span>
                <div>
                  <strong>{p.name}</strong>
                  <span>
                    {p.sku} · <StockIndicator stock={p.availableStock} />
                  </span>
                </div>
                <span className={`watch-stock ${p.availableStock === 0 ? 'out' : ''}`}>
                  {p.availableStock}
                  <small>left</small>
                </span>
              </Link>
            ))}
            {!d.lowStock.length && (
              <Empty
                title="Inventory looks healthy"
                description="No low-stock products right now."
              />
            )}
          </div>
          <Link className="panel-bottom-link" href="/inventory?stock=low">
            View inventory
            <ChevronRight size={15} />
          </Link>
        </section>
      </div>
      <div className="queue-grid">
        {[
          {
            title: 'Next up for packing',
            items: d.packing,
            status: 'PLACED',
            icon: PackageCheck,
            empty: 'All caught up on packing.',
          },
          {
            title: 'Ready for dispatch',
            items: d.dispatch,
            status: 'PACKED',
            icon: Truck,
            empty: 'No parcels waiting for dispatch.',
          },
        ].map((q) => (
          <section className="panel" key={q.status}>
            <div className="panel-heading">
              <div className="queue-title">
                <q.icon size={18} />
                <h2>{q.title}</h2>
                <span className="number-tag">{d.counts[q.status as 'PLACED' | 'PACKED']}</span>
              </div>
              <Link className="text-link" href={`/orders?status=${q.status}`}>
                Open queue
                <ChevronRight size={15} />
              </Link>
            </div>
            <div className="queue-list">
              {q.items.slice(0, 3).map((o) => (
                <Link href={`/orders/${o.id}`} key={o.id}>
                  <div>
                    <strong>{o.orderReference}</strong>
                    <span>
                      {o.totalQuantity} units · {timestamp(o.createdAtUtc)}
                    </span>
                  </div>
                  <span>{money(o.totalAmountInMinorUnits)}</span>
                  <ChevronRight size={16} />
                </Link>
              ))}
              {!q.items.length && <p className="queue-empty">{q.empty}</p>}
            </div>
          </section>
        ))}
      </div>
      <div className="workflow-note">
        <span className="workflow-note-icon">
          <PackageCheck size={19} />
        </span>
        <p>
          <strong>A clear path from placed to shipped.</strong> Stock is reserved when you place an
          order and restored when you cancel.
        </p>
        <Link href="/orders/new">
          Create an order
          <ChevronRight size={16} />
        </Link>
      </div>
    </>
  );
}
