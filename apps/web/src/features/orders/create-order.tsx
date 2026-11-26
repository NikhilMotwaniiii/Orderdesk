'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  Search,
  Plus,
  Trash2,
  ShoppingBag,
  ShieldCheck,
  Copy,
  Check,
  ChevronLeft,
  PackageCheck,
} from 'lucide-react';
import type { CreateOrder, MutationReceipt, Product } from '@orderdesk/contracts';
import { useCapabilities, useProducts, useRefresh } from '@/hooks/use-console';
import { ApiError, mutate } from '@/lib/api-client';
import { money } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { ErrorPanel, Loading, Success } from '@/components/common/feedback';
import { StockIndicator } from '@/components/common/indicators';
import { ProductIcon } from './components/product-icon';
import { QuantityInput } from './components/quantity-input';
import { CustomerCheckout, type CustomerFields } from './components/customer-checkout';
export function CreateOrderScreen() {
  const products = useProducts(),
    capabilities = useCapabilities(),
    refresh = useRefresh();
  const [cart, setCart] = useState<Record<string, number>>({}),
    [search, setSearch] = useState(''),
    [category, setCategory] = useState(''),
    [step, setStep] = useState<'products' | 'customer' | 'review'>('products'),
    [customer, setCustomer] = useState<CustomerFields | undefined>(),
    [receipt, setReceipt] = useState<MutationReceipt | null>(null),
    [copied, setCopied] = useState(false);
  const logical = useRef<{ payload: string; key: string } | null>(null);
  const action = useMutation({
    mutationFn: async (payload: CreateOrder) => {
      const text = JSON.stringify(payload);
      if (!logical.current || logical.current.payload !== text)
        logical.current = { payload: text, key: crypto.randomUUID() };
      return mutate<MutationReceipt>('/orders', 'POST', payload, logical.current.key);
    },
    onSuccess: async (r) => {
      setReceipt(r);
      setCart({});
      logical.current = null;
      await refresh();
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status > 0 && error.status < 500)
        logical.current = null;
      await refresh();
    },
  });
  if (products.isPending || capabilities.isPending) return <Loading />;
  if (products.error || capabilities.error)
    return (
      <ErrorPanel
        error={(products.error ?? capabilities.error)!}
        retry={() => {
          void products.refetch();
          void capabilities.refetch();
        }}
      />
    );
  const list = products.data,
    config = capabilities.data;
  const selected = list.filter((p) => cart[p.id]);
  const total = selected.reduce((a, p) => a + p.priceInMinorUnits * cart[p.id]!, 0),
    quantity = Object.values(cart).reduce((a, b) => a + b, 0);
  const filtered = list.filter(
    (p) =>
      (!category || p.category === category) &&
      `${p.name} ${p.sku}`.toLowerCase().includes(search.toLowerCase()),
  );
  const update = (id: string, n: number) => {
    if (action.isPending) return;
    setCart((c) => {
      const next = { ...c };
      if (n <= 0) delete next[id];
      else next[id] = n;
      return next;
    });
  };
  const submit = () =>
    action.mutate({
      items: selected.map((p) => ({ productId: p.id, quantity: cart[p.id]! })),
      ...customer,
    });
  if (receipt)
    return (
      <>
        <div className="page-heading">
          <div>
            <p className="eyebrow">ORDER CREATED</p>
            <h1>You’re all set.</h1>
            <p>The order is placed and stock has been reserved.</p>
          </div>
        </div>
        <section className="panel success-card">
          <span className="success-mark">
            <PackageCheck size={36} />
          </span>
          <h2>{receipt.orderReference}</h2>
          <p>Ready for the packing team.</p>
          <div className="success-actions">
            <Link href={`/orders/${receipt.id}`} className="button button-primary">
              View order
            </Link>
            <Button
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(receipt.orderReference);
                setCopied(true);
              }}
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}Copy reference
            </Button>
          </div>
          <Button
            variant="ghost"
            onClick={() => {
              setReceipt(null);
              setCustomer(undefined);
              setStep('products');
              action.reset();
            }}
          >
            Create another order
          </Button>
        </section>
      </>
    );
  return (
    <>
      <Link href="/orders" className="back-link">
        <ChevronLeft size={15} />
        All orders
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">PHONE ORDER ENTRY</p>
          <h1>Create an order</h1>
          <p>Select products, check the quantities, and you’re ready to go.</p>
        </div>
        <span className="soft-label">
          <ShieldCheck size={15} />
          Stock checked at placement
        </span>
      </div>
      {config.mobileVerification && (
        <div className="checkout-steps">
          <span className={step === 'products' ? 'current' : ''}>1 · Products</span>
          <span className={step === 'customer' ? 'current' : ''}>2 · Customer & verification</span>
          <span className={step === 'review' ? 'current' : ''}>3 · Review & place</span>
        </div>
      )}
      {action.error && <ErrorPanel error={action.error} />}
      <div className="create-grid">
        <div>
          {step === 'customer' ? (
            <CustomerCheckout
              config={config}
              onBack={() => {
                setCustomer(undefined);
                setStep('products');
              }}
              onComplete={(value) => {
                setCustomer(value);
                setStep('review');
              }}
            />
          ) : step === 'review' ? (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Review customer & delivery</h2>
                  <p>Confirm the details before reserving stock.</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setCustomer(undefined);
                    setStep('customer');
                  }}
                >
                  Edit details
                </Button>
              </div>
              <div className="review-details">
                <h3>{customer?.customerName}</h3>
                <p>{customer?.mobileNumber}</p>
                {customer?.deliveryAddress && (
                  <p>
                    {customer.deliveryAddress.addressLine1}
                    <br />
                    {customer.deliveryAddress.addressLine2}
                    <br />
                    {customer.deliveryAddress.city}, {customer.deliveryAddress.state}{' '}
                    {customer.deliveryAddress.postalCode}
                    <br />
                    {customer.deliveryAddress.country}
                  </p>
                )}
                <Success>
                  Mobile verification completed. Only synthetic customer information should be used.
                </Success>
                <Button variant="outline" onClick={() => setStep('products')}>
                  Edit selected products
                </Button>
              </div>
            </section>
          ) : (
            <section className="panel catalogue-panel">
              <div className="panel-heading">
                <div>
                  <h2>
                    Product catalogue <span className="number-tag">{list.length}</span>
                  </h2>
                  <p>Current prices and available inventory.</p>
                </div>
              </div>
              <div className="filter-bar">
                <label className="search-input">
                  <Search size={17} />
                  <input
                    aria-label="Search products"
                    placeholder="Search products or SKU…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <select
                  aria-label="Product category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="">All categories</option>
                  {[...new Set(list.map((p) => p.category))].sort().map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="catalogue-table-head">
                <span>Product</span>
                <span>Price</span>
                <span>Available</span>
                <span />
              </div>
              <div className="catalogue-list">
                {filtered.map((p) => (
                  <ProductRow
                    key={p.id}
                    product={p}
                    selected={cart[p.id] ?? 0}
                    conflict={
                      action.error instanceof ApiError && action.error.details?.productId === p.id
                    }
                    add={() => update(p.id, (cart[p.id] ?? 0) + 1)}
                  />
                ))}
                {!filtered.length && (
                  <div className="empty">
                    <h3>No products found</h3>
                    <p>Try a different name, SKU or category.</p>
                  </div>
                )}
              </div>
              <div className="catalogue-footer">
                <span>{filtered.length} products</span>
                <span>Availability is confirmed when you place the order.</span>
              </div>
            </section>
          )}
        </div>
        <aside className="cart-column">
          <section className="panel order-cart">
            <div className="panel-heading">
              <div className="cart-title">
                <ShoppingBag size={18} />
                <h2>Order summary</h2>
              </div>
              <span className="number-tag">{quantity}</span>
            </div>
            {selected.length ? (
              <div className="cart-items">
                {selected.map((p) => (
                  <div className="cart-item" key={p.id}>
                    <div className="cart-item-top">
                      <ProductIcon sku={p.sku} small />
                      <div>
                        <strong>{p.name}</strong>
                        <span>{money(p.priceInMinorUnits)} each</span>
                      </div>
                      <button
                        aria-label={`Remove ${p.name}`}
                        className="icon-button"
                        disabled={action.isPending}
                        onClick={() => update(p.id, 0)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <div className="cart-item-bottom">
                      <QuantityInput
                        label={p.name}
                        value={cart[p.id]!}
                        max={999}
                        onChange={(n) => update(p.id, n)}
                      />
                      <strong>{money(p.priceInMinorUnits * cart[p.id]!)}</strong>
                    </div>
                    {cart[p.id]! > p.availableStock && (
                      <p className="field-error">
                        Requested {cart[p.id]}; only {p.availableStock} available.
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="cart-empty">
                <ShoppingBag size={29} />
                <h3>Your order starts here</h3>
                <p>Add products from the catalogue to build this order.</p>
              </div>
            )}
            <div className="cart-summary">
              <div>
                <span>Distinct products</span>
                <span>{selected.length}</span>
              </div>
              <div>
                <span>Total quantity</span>
                <span>{quantity} units</span>
              </div>
              <div className="cart-total">
                <span>Order total</span>
                <strong>{money(total)}</strong>
              </div>
              <Button
                className="full-width"
                disabled={!selected.length || action.isPending || step === 'customer'}
                onClick={() =>
                  config.mobileVerification && step === 'products'
                    ? setStep(customer ? 'review' : 'customer')
                    : submit()
                }
              >
                {action.isPending
                  ? 'Placing order…'
                  : config.mobileVerification && step === 'products'
                    ? 'Continue to customer'
                    : 'Place order'}
              </Button>
              <p className="cart-help">
                <ShieldCheck size={14} />
                Stock is reserved only after successful placement.
              </p>
            </div>
          </section>
          <div className="order-entry-note">
            <strong>Taking an order over the phone?</strong>
            <p>
              Keep the catalogue and order summary in view. You can adjust quantities before
              placing.
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
function ProductRow({
  product: p,
  selected,
  conflict,
  add,
}: {
  product: Product;
  selected: number;
  conflict: boolean;
  add: () => void;
}) {
  return (
    <div className={`catalogue-row ${conflict ? 'catalogue-conflict' : ''}`}>
      <div className="product-name-cell">
        <ProductIcon sku={p.sku} />
        <div>
          <strong>{p.name}</strong>
          <span>
            {p.sku} <i /> {p.category}
          </span>
        </div>
      </div>
      <strong className="catalogue-price">{money(p.priceInMinorUnits)}</strong>
      <div className="catalogue-availability">
        <strong>
          {p.availableStock} <span>units</span>
        </strong>
        <StockIndicator stock={p.availableStock} />
      </div>
      <Button
        variant={selected ? 'outline' : 'ghost'}
        size="sm"
        aria-label={`Add ${p.name}`}
        disabled={p.availableStock === 0 || selected >= p.availableStock}
        onClick={add}
      >
        {selected ? (
          <>
            <Check size={14} />
            {selected} added
          </>
        ) : (
          <>
            <Plus size={15} />
            Add
          </>
        )}
      </Button>
    </div>
  );
}
