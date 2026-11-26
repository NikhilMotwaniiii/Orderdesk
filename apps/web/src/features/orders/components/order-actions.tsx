'use client';
import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { PackageCheck, Truck, CheckCircle2, PencilLine, X, AlertTriangle } from 'lucide-react';
import type { OrderDetail, Capabilities, MutationReceipt } from '@orderdesk/contracts';
import { ApiError, mutate } from '@/lib/api-client';
import { useRefresh } from '@/hooks/use-console';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ErrorPanel, Success } from '@/components/common/feedback';
import { QuantityInput } from './quantity-input';
import { EvidenceUploader } from './evidence-uploader';
import { money, statusLabel } from '@/lib/utils';
export function OrderActions({ order, config }: { order: OrderDetail; config: Capabilities }) {
  const [dialog, setDialog] = useState<string | null>(null),
    [reason, setReason] = useState(''),
    [repacked, setRepacked] = useState(false),
    [quantities, setQuantities] = useState<Record<string, number>>({}),
    [evidence, setEvidence] = useState<string[]>([]),
    [notice, setNotice] = useState('');
  const [actionVersion, setActionVersion] = useState(order.version);
  const logical = useRef<{ payload: string; key: string } | null>(null),
    refresh = useRefresh();
  const action = useMutation({
    mutationFn: async ({ url, body, method }: { url: string; body: object; method: string }) => {
      const text = JSON.stringify({ url, body });
      if (!logical.current || logical.current.payload !== text)
        logical.current = { payload: text, key: crypto.randomUUID() };
      return mutate<MutationReceipt>(url, method, body, logical.current.key);
    },
    onSuccess: async (r) => {
      logical.current = null;
      setDialog(null);
      setNotice(
        r.status === 'CANCELLED'
          ? 'Order cancelled. Allocated stock has been restored.'
          : dialog === 'modify'
            ? 'Order quantities updated. Released stock is available again.'
            : `Order marked as ${statusLabel(r.status).toLowerCase()}.`,
      );
      await refresh();
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status > 0 && error.status < 500)
        logical.current = null;
      await refresh();
    },
  });
  function open(name: string) {
    setActionVersion(order.version);
    setReason('');
    setRepacked(false);
    setEvidence([]);
    setQuantities(Object.fromEntries(order.items.map((i) => [i.productId, i.quantity])));
    action.reset();
    setDialog(name);
    setNotice('');
  }
  const next = order.allowedActions.find((s) => s !== 'CANCELLED'),
    canCancel = order.allowedActions.includes('CANCELLED');
  const changes = order.items.filter((i) => (quantities[i.productId] ?? i.quantity) < i.quantity),
    restored =
      dialog === 'modify'
        ? changes.reduce((a, i) => a + i.quantity - (quantities[i.productId] ?? i.quantity), 0)
        : order.totalQuantity;
  const revised = order.items.reduce(
    (a, i) => a + (quantities[i.productId] ?? i.quantity) * i.unitPriceInMinorUnits,
    0,
  );
  const required =
    dialog === 'PACKED'
      ? config.requirePackingEvidence
      : dialog === 'DELIVERED'
        ? config.requireDeliveryEvidence
        : false;
  return (
    <>
      {notice && <Success>{notice}</Success>}
      <section className="panel action-panel">
        <div className="panel-heading">
          <h2>Next action</h2>
        </div>
        <div className="action-panel-body">
          {next ? (
            <>
              <p>
                {next === 'PACKED'
                  ? 'Check all products and quantities before confirming the parcel is packed.'
                  : next === 'SHIPPED'
                    ? 'Confirm this parcel has been handed over for dispatch.'
                    : 'Confirm the order has reached the customer.'}
              </p>
              <Button className="full-width" onClick={() => open(next)}>
                {next === 'PACKED' ? (
                  <PackageCheck size={17} />
                ) : next === 'SHIPPED' ? (
                  <Truck size={17} />
                ) : (
                  <CheckCircle2 size={17} />
                )}
                Mark as {statusLabel(next).toLowerCase()}
              </Button>
            </>
          ) : (
            <p>
              {order.status === 'CANCELLED'
                ? 'This order is cancelled. Its allocated stock was released back to inventory.'
                : 'This order has completed its fulfilment workflow.'}
            </p>
          )}
          {config.partialCancellation && canCancel && (
            <Button variant="outline" className="full-width" onClick={() => open('modify')}>
              <PencilLine size={15} />
              Modify quantities
            </Button>
          )}
          {canCancel && (
            <Button
              variant="ghost"
              className="cancel-action full-width"
              onClick={() => open('CANCELLED')}
            >
              <X size={15} />
              Cancel order
            </Button>
          )}
        </div>
      </section>
      <Dialog
        open={!!dialog}
        onOpenChange={(value) => {
          if (!action.isPending && !value) setDialog(null);
        }}
        title={
          dialog === 'modify'
            ? 'Reduce order quantities'
            : dialog === 'CANCELLED'
              ? `Cancel ${order.orderReference}?`
              : `Mark ${order.orderReference} as ${dialog ? statusLabel(dialog).toLowerCase() : ''}?`
        }
        description={
          dialog === 'CANCELLED'
            ? 'This cannot be reversed. The products below will return to available inventory.'
            : dialog === 'modify'
              ? 'Only quantity reductions are supported. Released items return to available inventory.'
              : 'Confirm the physical fulfilment step before updating the order.'
        }
      >
        {action.error && <ErrorPanel error={action.error} />}
        <div className="dialog-body">
          {(dialog === 'CANCELLED' || dialog === 'modify') && (
            <>
              <div className="release-items">
                {order.items
                  .filter((i) => i.quantity > 0)
                  .map((i) => (
                    <div key={i.id}>
                      <div>
                        <strong>{i.productNameSnapshot}</strong>
                        <span>{i.productSkuSnapshot}</span>
                      </div>
                      {dialog === 'modify' ? (
                        <QuantityInput
                          label={i.productNameSnapshot}
                          min={0}
                          max={i.quantity}
                          value={quantities[i.productId] ?? i.quantity}
                          onChange={(n) => setQuantities((q) => ({ ...q, [i.productId]: n }))}
                        />
                      ) : (
                        <strong>+{i.quantity} units</strong>
                      )}
                    </div>
                  ))}
              </div>
              <div className="notice notice-warning">
                <AlertTriangle size={17} />
                <div>
                  {restored} units will return to inventory.
                  {dialog === 'modify' && (
                    <p>
                      Revised order total: {money(revised)}
                      {revised === 0 ? ' · All items removed: this will cancel the order.' : ''}
                    </p>
                  )}
                </div>
              </div>
              <label className="field">
                {dialog === 'modify' || config.partialCancellation
                  ? 'Reason (required)'
                  : 'Reason (optional)'}
                <textarea
                  value={reason}
                  maxLength={500}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Describe why the customer requested this change…"
                />
              </label>
              {dialog === 'modify' && order.status === 'PACKED' && (
                <label className="checkbox-field">
                  <input
                    type="checkbox"
                    checked={repacked}
                    onChange={(e) => setRepacked(e.target.checked)}
                  />
                  I removed the released items from the parcel and repacked it.
                </label>
              )}
            </>
          )}
          {((dialog === 'PACKED' && config.packingEvidence) ||
            (dialog === 'DELIVERED' && config.deliveryEvidence)) && (
            <EvidenceUploader
              key={`${dialog}-${order.version}`}
              orderId={order.id}
              version={order.version}
              type={dialog === 'PACKED' ? 'PACKING_PROOF' : 'DELIVERY_PROOF'}
              onChange={setEvidence}
            />
          )}
        </div>
        <div className="dialog-actions">
          <Button variant="outline" disabled={action.isPending} onClick={() => setDialog(null)}>
            Keep order unchanged
          </Button>
          <Button
            variant={dialog === 'CANCELLED' ? 'destructive' : 'default'}
            disabled={
              action.isPending ||
              (actionVersion !== order.version &&
                action.error instanceof ApiError &&
                action.error.code === 'ORDER_VERSION_CONFLICT') ||
              ((dialog === 'modify' || (dialog === 'CANCELLED' && config.partialCancellation)) &&
                reason.trim().length < 3) ||
              (dialog === 'modify' &&
                (!changes.length || (order.status === 'PACKED' && !repacked))) ||
              (required && !evidence.length)
            }
            onClick={() => {
              if (dialog === 'CANCELLED')
                action.mutate({
                  url: `/orders/${order.id}/cancel`,
                  method: 'POST',
                  body: {
                    expectedVersion: actionVersion,
                    ...(reason.trim() ? { reason: reason.trim() } : {}),
                  },
                });
              else if (dialog === 'modify')
                action.mutate({
                  url: `/orders/${order.id}/items`,
                  method: 'PATCH',
                  body: {
                    expectedVersion: actionVersion,
                    reason: reason.trim(),
                    repacked,
                    items: changes.map((i) => ({
                      productId: i.productId,
                      quantity: quantities[i.productId],
                    })),
                  },
                });
              else
                action.mutate({
                  url: `/orders/${order.id}/status`,
                  method: 'PATCH',
                  body: {
                    expectedVersion: actionVersion,
                    status: dialog,
                    ...(evidence.length ? { evidenceIds: evidence } : {}),
                  },
                });
            }}
          >
            {action.isPending
              ? 'Saving…'
              : dialog === 'CANCELLED'
                ? 'Confirm cancellation'
                : dialog === 'modify'
                  ? 'Confirm quantity reduction'
                  : 'Confirm status update'}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
