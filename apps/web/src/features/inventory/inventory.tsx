'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Search, ChevronLeft, RefreshCw, Boxes, History } from 'lucide-react';
import type { Product, Movement } from '@orderdesk/contracts';
import { useProducts } from '@/hooks/use-console';
import { api } from '@/lib/api-client';
import { money, timestamp } from '@/lib/utils';
import { ErrorPanel, Loading, Empty } from '@/components/common/feedback';
import { StockIndicator } from '@/components/common/indicators';
import { ProductIcon } from '@/features/orders/components/product-icon';
import { Button } from '@/components/ui/button';
export function Inventory() {
  const query = useProducts(),
    params = useSearchParams();
  const [search, setSearch] = useState(''),
    [stock, setStock] = useState(params.get('stock') ?? ''),
    [category, setCategory] = useState('');
  if (query.isPending) return <Loading />;
  if (query.error) return <ErrorPanel error={query.error} retry={() => query.refetch()} />;
  const list = query.data.filter(
    (p) =>
      `${p.name} ${p.sku}`.toLowerCase().includes(search.toLowerCase()) &&
      (!category || p.category === category) &&
      (!stock || (stock === 'low' ? p.availableStock <= 5 : p.availableStock === 0)),
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">STOCK VISIBILITY</p>
          <h1>Inventory</h1>
          <p>A clear view of what’s available, and where it went.</p>
        </div>
        <Button variant="outline" onClick={() => query.refetch()}>
          <RefreshCw size={15} />
          Refresh stock
        </Button>
      </div>
      <div className="inventory-summary">
        <div>
          <Boxes size={18} />
          <span>
            <strong>{query.data.length}</strong> catalogue products
          </span>
        </div>
        <div>
          <span className="summary-dot amber" />
          <span>
            <strong>
              {query.data.filter((p) => p.availableStock > 0 && p.availableStock <= 5).length}
            </strong>{' '}
            low stock
          </span>
        </div>
        <div>
          <span className="summary-dot red" />
          <span>
            <strong>{query.data.filter((p) => p.availableStock === 0).length}</strong> out of stock
          </span>
        </div>
      </div>
      <section className="panel">
        <div className="filter-bar">
          <label className="search-input">
            <Search size={17} />
            <input
              aria-label="Search inventory"
              placeholder="Search product name or SKU…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div className="filter-controls">
            <select
              aria-label="Inventory category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">All categories</option>
              {[...new Set(query.data.map((p) => p.category))].sort().map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label="Stock availability"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
            >
              <option value="">All stock levels</option>
              <option value="low">Low & out of stock</option>
              <option value="out">Out of stock</option>
            </select>
          </div>
        </div>
        {list.length ? (
          <div className="table-scroll">
            <table className="data-table inventory-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Unit price</th>
                  <th>Available</th>
                  <th>Stock status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link className="product-name-cell" href={`/inventory/${p.id}`}>
                        <ProductIcon sku={p.sku} />
                        <div>
                          <strong>{p.name}</strong>
                          <span>{p.sku}</span>
                        </div>
                      </Link>
                    </td>
                    <td>{p.category}</td>
                    <td className="money-cell">{money(p.priceInMinorUnits)}</td>
                    <td>
                      <strong>{p.availableStock}</strong>
                      <span className="muted"> units</span>
                    </td>
                    <td>
                      <StockIndicator stock={p.availableStock} />
                    </td>
                    <td>
                      <Link className="text-link" href={`/inventory/${p.id}`}>
                        <History size={15} />
                        History
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="No matching products"
            description="Try a different search or stock filter."
          />
        )}
        <div className="catalogue-footer">
          <span>{list.length} products</span>
          <span>Read-only inventory · Updated by order operations</span>
        </div>
      </section>
    </>
  );
}
export function ProductDetail({ id }: { id: string }) {
  const [page, setPage] = useState(1);
  const product = useQuery({
    queryKey: ['products', id],
    queryFn: () => api<Product>(`/products/${id}`),
  });
  const movements = useQuery({
    queryKey: ['movements', id, page],
    queryFn: () => api<Movement[]>(`/products/${id}/movements?page=${page}`),
  });
  if (product.isPending || movements.isPending) return <Loading />;
  if (product.error || movements.error)
    return (
      <ErrorPanel
        error={(product.error ?? movements.error)!}
        retry={() => {
          void product.refetch();
          void movements.refetch();
        }}
      />
    );
  const p = product.data;
  return (
    <>
      <Link href="/inventory" className="back-link">
        <ChevronLeft size={15} />
        Inventory
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">PRODUCT STOCK HISTORY</p>
          <div className="detail-title">
            <ProductIcon sku={p.sku} />
            <h1>{p.name}</h1>
          </div>
          <p>
            {p.sku} · {p.category}
          </p>
        </div>
        <StockIndicator stock={p.availableStock} />
      </div>
      <div className="inventory-product-facts">
        <div>
          <span>Available stock</span>
          <strong>
            {p.availableStock} <small>units</small>
          </strong>
        </div>
        <div>
          <span>Current unit price</span>
          <strong>{money(p.priceInMinorUnits)}</strong>
        </div>
        <p>{p.description}</p>
      </div>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Inventory movements</h2>
            <p>Every allocation and release, recorded with its order.</p>
          </div>
          <History size={19} />
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Movement</th>
                <th>Order</th>
                <th>Quantity</th>
                <th>Before</th>
                <th>After</th>
                <th>Recorded</th>
              </tr>
            </thead>
            <tbody>
              {movements.data.map((m) => (
                <tr key={m.id}>
                  <td>
                    {m.movementType
                      .toLowerCase()
                      .replaceAll('_', ' ')
                      .replace(/^./, (c) => c.toUpperCase())}
                  </td>
                  <td>
                    {m.orderId ? (
                      <Link className="text-link" href={`/orders/${m.orderId}`}>
                        {m.order?.orderReference}
                      </Link>
                    ) : (
                      'Catalogue seed'
                    )}
                  </td>
                  <td className={m.quantityDelta > 0 ? 'positive' : 'negative'}>
                    {m.quantityDelta > 0 ? '+' : ''}
                    {m.quantityDelta}
                  </td>
                  <td>{m.balanceBefore}</td>
                  <td>
                    <strong>{m.balanceAfter}</strong>
                  </td>
                  <td>{timestamp(m.createdAtUtc)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="pagination">
          <span>
            Page {page} · {movements.data.length} movements
          </span>
          <div>
            <Button
              variant="outline"
              size="sm"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={movements.data.length < 50}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
