'use client';
import Link from 'next/link';
import { useState } from 'react';
import {
  ChevronLeft,
  Copy,
  Check,
  Clock3,
  PackageCheck,
  Truck,
  CheckCircle2,
  RefreshCw,
  MapPin,
  History,
  FileImage,
} from 'lucide-react';
import { useCapabilities, useOrder } from '@/hooks/use-console';
import { money, statusLabel, timestamp } from '@/lib/utils';
import { StatusIndicator } from '@/components/common/indicators';
import { ErrorPanel, Loading } from '@/components/common/feedback';
import { Button } from '@/components/ui/button';
import { ProductIcon } from './components/product-icon';
import { OrderActions } from './components/order-actions';
export function OrderDetailScreen({ id }: { id: string }) {
  const query = useOrder(id),
    capabilities = useCapabilities();
  const [copied, setCopied] = useState(false);
  if (query.isPending || capabilities.isPending) return <Loading />;
  if (query.error || capabilities.error)
    return (
      <ErrorPanel
        error={(query.error ?? capabilities.error)!}
        retry={() => {
          void query.refetch();
          void capabilities.refetch();
        }}
      />
    );
  const o = query.data,
    config = capabilities.data;
  const steps = [
    { status: 'PLACED', icon: Clock3 },
    { status: 'PACKED', icon: PackageCheck },
    { status: 'SHIPPED', icon: Truck },
    ...(config.deliveredStatus ? [{ status: 'DELIVERED', icon: CheckCircle2 }] : []),
  ];
  const index = steps.findIndex((s) => s.status === o.status);
  return (
    <>
      <Link className="back-link" href="/orders">
        <ChevronLeft size={15} />
        All orders
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ORDER DETAILS · REVISION {o.version}</p>
          <div className="detail-title">
            <h1>{o.orderReference}</h1>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Copy order reference"
              onClick={async () => {
                await navigator.clipboard.writeText(o.orderReference);
                setCopied(true);
              }}
            >
              {copied ? <Check size={17} /> : <Copy size={17} />}
            </Button>
            <StatusIndicator status={o.status} />
          </div>
          <p>Created {timestamp(o.createdAtUtc)}</p>
        </div>
        <Button variant="outline" onClick={() => query.refetch()}>
          <RefreshCw size={15} />
          Refresh order
        </Button>
      </div>
      <section
        className={`panel fulfilment-progress ${o.status === 'CANCELLED' ? 'cancelled-progress' : ''}`}
      >
        {o.status === 'CANCELLED' ? (
          <div>
            <StatusIndicator status="CANCELLED" />
            <strong>Order cancelled · {timestamp(o.statusChangedAtUtc)}</strong>
            <p>{o.cancellationReason ?? 'Allocated stock has been restored.'}</p>
          </div>
        ) : (
          steps.map((s, i) => (
            <div className={`progress-step ${i <= index ? 'progress-done' : ''}`} key={s.status}>
              <span>{i < index ? <Check size={17} /> : <s.icon size={17} />}</span>
              <div>
                <strong>{statusLabel(s.status)}</strong>
                <small>
                  {o.history.find((h) => h.newStatus === s.status)
                    ? timestamp(o.history.find((h) => h.newStatus === s.status)!.createdAtUtc)
                    : 'Pending'}
                </small>
              </div>
            </div>
          ))
        )}
      </section>
      <div className="detail-grid">
        <div>
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>
                  Order items <span className="number-tag">{o.distinctProducts}</span>
                </h2>
                <p>{o.totalQuantity} units in this order</p>
              </div>
              <span className="soft-label">{o.currency}</span>
            </div>
            <div className="table-scroll">
              <table className="data-table item-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Unit price</th>
                    <th>Quantity</th>
                    <th className="align-right">Line total</th>
                  </tr>
                </thead>
                <tbody>
                  {o.items.map((i) => (
                    <tr key={i.id} className={i.quantity === 0 ? 'removed-item' : ''}>
                      <td>
                        <div className="product-name-cell">
                          <ProductIcon sku={i.productSkuSnapshot} small />
                          <div>
                            <strong>{i.productNameSnapshot}</strong>
                            <span>
                              {i.productSkuSnapshot}
                              {i.quantity === 0 ? ' · Removed' : ''}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>{money(i.unitPriceInMinorUnits)}</td>
                      <td>
                        {i.quantity}
                        {i.originalQuantity !== i.quantity && (
                          <span className="cell-secondary">Originally {i.originalQuantity}</span>
                        )}
                      </td>
                      <td className="align-right money-cell">{money(i.lineTotalInMinorUnits)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="order-value">
              <div>
                {o.originalTotalAmountInMinorUnits !== o.totalAmountInMinorUnits && (
                  <p>
                    Original value <span>{money(o.originalTotalAmountInMinorUnits)}</span>
                  </p>
                )}
                <h3>
                  {o.status === 'CANCELLED' ? 'Historical order value' : 'Order total'}
                  <strong>{money(o.totalAmountInMinorUnits)}</strong>
                </h3>
                {o.status === 'CANCELLED' && <small>Cancelled · This amount is not payable.</small>}
              </div>
            </div>
          </section>
          {o.customerNameSnapshot && (
            <section className="panel customer-detail">
              <div className="panel-heading">
                <h2>Customer & delivery</h2>
                <MapPin size={17} />
              </div>
              <div className="customer-detail-body">
                <div>
                  <strong>{o.customerNameSnapshot}</strong>
                  <p>{o.customerMobileSnapshot}</p>
                </div>
                {o.deliveryAddressSnapshot && (
                  <address>
                    {o.deliveryAddressSnapshot.addressLine1}
                    <br />
                    {o.deliveryAddressSnapshot.addressLine2 && (
                      <>
                        {o.deliveryAddressSnapshot.addressLine2}
                        <br />
                      </>
                    )}
                    {o.deliveryAddressSnapshot.city}, {o.deliveryAddressSnapshot.state}{' '}
                    {o.deliveryAddressSnapshot.postalCode}
                    <br />
                    {o.deliveryAddressSnapshot.country}
                  </address>
                )}
              </div>
            </section>
          )}
          <section className="panel activity-panel">
            <div className="panel-heading">
              <div className="queue-title">
                <History size={18} />
                <h2>Order activity</h2>
              </div>
              <span className="muted">Anonymous operations</span>
            </div>
            <div className="activity-timeline">
              {[
                ...o.history.map((h) => ({
                  id: h.id,
                  time: h.createdAtUtc,
                  title: `Order ${statusLabel(h.newStatus).toLowerCase()}`,
                  description:
                    h.reason ??
                    (h.newStatus === 'PLACED'
                      ? 'Inventory allocated and order confirmed.'
                      : h.newStatus === 'CANCELLED'
                        ? 'Remaining allocation returned to inventory.'
                        : 'Fulfilment status updated.'),
                })),
                ...o.modifications.map((m) => ({
                  id: m.id,
                  time: m.createdAtUtc,
                  title: `Quantities reduced · revision ${m.resultingVersion}`,
                  description: `${m.reason} · ${m.items.reduce((a, i) => a + i.restoredQuantity, 0)} units released. ${money(m.previousTotalInMinorUnits)} → ${money(m.resultingTotalInMinorUnits)}`,
                })),
              ]
                .sort((a, b) => b.time.localeCompare(a.time))
                .map((a) => (
                  <div className="activity-entry" key={a.id}>
                    <span className="activity-dot" />
                    <div>
                      <strong>{a.title}</strong>
                      <p>{a.description}</p>
                      <time>{timestamp(a.time)}</time>
                    </div>
                  </div>
                ))}
            </div>
          </section>
          {o.evidence.length > 0 && (
            <section className="panel">
              <div className="panel-heading">
                <h2>Photo evidence</h2>
                <FileImage size={18} />
              </div>
              <div className="evidence-gallery">
                {o.evidence.map((e) => (
                  <a key={e.id} href={e.url} target="_blank" rel="noreferrer">
                    <span
                      style={{ backgroundImage: `url("${e.url}")` }}
                      role="img"
                      aria-label={
                        e.evidenceType === 'PACKING_PROOF' ? 'Packing proof' : 'Delivery proof'
                      }
                    />
                    <strong>
                      {e.evidenceType === 'PACKING_PROOF' ? 'Packing proof' : 'Delivery proof'}
                    </strong>
                    <small>
                      Revision {e.orderVersion}
                      {o.status === 'PACKED' && e.orderVersion < o.version
                        ? ' · Earlier revision'
                        : ''}
                    </small>
                  </a>
                ))}
              </div>
            </section>
          )}
        </div>
        <aside>
          <OrderActions key={o.id} order={o} config={config} />
          <section className="panel order-facts">
            <h2>Order information</h2>
            <dl>
              <div>
                <dt>Reference</dt>
                <dd>{o.orderReference}</dd>
              </div>
              <div>
                <dt>Last status change</dt>
                <dd>{timestamp(o.statusChangedAtUtc)}</dd>
              </div>
              <div>
                <dt>Last modified</dt>
                <dd>{timestamp(o.modifiedAtUtc)}</dd>
              </div>
              <div>
                <dt>Revision</dt>
                <dd>{o.version}</dd>
              </div>
            </dl>
            <p>Stock and status changes are confirmed by the server before appearing here.</p>
          </section>
        </aside>
      </div>
    </>
  );
}
