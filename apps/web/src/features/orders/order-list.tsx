'use client';
import { useEffect, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import {
  Search,
  SlidersHorizontal,
  RefreshCw,
  X,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
} from 'lucide-react';
import type { OrderSummary, Page as PageData } from '@orderdesk/contracts';
import { api } from '@/lib/api-client';
import { dateRange } from '@/lib/utils';
import { useCapabilities } from '@/hooks/use-console';
import { NewOrderLink } from '@/components/layout/app-shell';
import { ErrorPanel, Loading, Empty } from '@/components/common/feedback';
import { Button } from '@/components/ui/button';
import { OrderTable } from './components/order-table';
export function OrderList() {
  const params = useSearchParams(),
    router = useRouter();
  const [, startTransition] = useTransition();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const { data: config } = useCapabilities();
  function change(values: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries({ ...values, page: values.page ?? '1' })) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    startTransition(() => router.replace(`/orders?${next}`, { scroll: false }));
  }
  useEffect(() => {
    const timer = setTimeout(() => {
      if (search !== (params.get('search') ?? '')) {
        const next = new URLSearchParams(params.toString());
        if (search) next.set('search', search);
        else next.delete('search');
        next.set('page', '1');
        router.replace(`/orders?${next}`, { scroll: false });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search, params, router]);
  const query = new URLSearchParams(params.toString());
  for (const key of ['preset', 'start', 'end']) query.delete(key);
  for (const [k, v] of Object.entries(
    dateRange(
      params.get('preset') ?? '',
      params.get('start') ?? undefined,
      params.get('end') ?? undefined,
    ),
  ))
    if (v) query.set(k, v);
  const orders = useQuery({
    queryKey: ['orders', query.toString()],
    queryFn: () => api<PageData<OrderSummary>>(`/orders?${query}`),
    placeholderData: keepPreviousData,
  });
  const statuses = [
    '',
    'PLACED',
    'PACKED',
    'SHIPPED',
    ...(config?.deliveredStatus ? ['DELIVERED'] : []),
    'CANCELLED',
  ];
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ORDER MANAGEMENT</p>
          <h1>Orders</h1>
          <p>Every order, from the first call to the final parcel.</p>
        </div>
        <NewOrderLink />
      </div>
      <section className="panel">
        <div className="status-tabs" role="tablist" aria-label="Order status">
          {statuses.map((s) => (
            <button
              role="tab"
              aria-selected={(params.get('status') ?? '') === s}
              key={s}
              onClick={() => change({ status: s })}
              className={(params.get('status') ?? '') === s ? 'active' : ''}
            >
              {s ? s.charAt(0) + s.slice(1).toLowerCase() : 'All orders'}
            </button>
          ))}
        </div>
        <div className="filter-bar">
          <label className="search-input">
            <Search size={17} />
            <input
              aria-label="Search order reference"
              placeholder="Search by order reference…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button aria-label="Clear search" onClick={() => setSearch('')}>
                <X size={15} />
              </button>
            )}
          </label>
          <div className="filter-controls">
            <label>
              <span className="sr-only">Date field</span>
              <select
                value={params.get('dateField') ?? 'createdAtUtc'}
                onChange={(e) => change({ dateField: e.target.value })}
              >
                <option value="createdAtUtc">Created date</option>
                <option value="statusChangedAtUtc">Status changed</option>
              </select>
            </label>
            <label>
              <span className="sr-only">Date range</span>
              <select
                value={params.get('preset') ?? ''}
                onChange={(e) => change({ preset: e.target.value })}
              >
                <option value="">All dates</option>
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="custom">Custom range</option>
              </select>
            </label>
            <Button
              variant="outline"
              size="icon"
              aria-label="Refresh orders"
              onClick={() => orders.refetch()}
            >
              <RefreshCw size={16} className={orders.isFetching ? 'spin' : ''} />
            </Button>
          </div>
        </div>
        {params.get('preset') === 'custom' && (
          <div className="custom-dates">
            <label>
              From
              <input
                type="date"
                value={params.get('start') ?? ''}
                onChange={(e) => change({ start: e.target.value })}
              />
            </label>
            <label>
              Through
              <input
                type="date"
                value={params.get('end') ?? ''}
                onChange={(e) => change({ end: e.target.value })}
              />
            </label>
            <small>Uses your local timezone, including the final day.</small>
          </div>
        )}
        <div className="table-toolbar">
          <span>
            <ClipboardList size={15} />
            {orders.data?.total ?? '—'} matching orders
            {orders.isPlaceholderData ? ' · Updating…' : ''}
          </span>
          <div>
            <SlidersHorizontal size={14} />
            <select
              aria-label="Sort orders"
              value={`${params.get('sort') ?? 'createdAtUtc'}:${params.get('direction') ?? 'desc'}`}
              onChange={(e) => {
                const [sort, direction] = e.target.value.split(':');
                change({ sort: sort!, direction: direction! });
              }}
            >
              <option value="createdAtUtc:desc">Newest first</option>
              <option value="createdAtUtc:asc">Oldest first</option>
              <option value="statusChangedAtUtc:desc">Recently changed</option>
              <option value="totalAmountInMinorUnits:desc">Highest total</option>
            </select>
            {params.toString() && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearch('');
                  router.replace('/orders');
                }}
              >
                Clear filters
                <X size={13} />
              </Button>
            )}
          </div>
        </div>
        {orders.isPending ? (
          <Loading />
        ) : orders.error ? (
          <ErrorPanel error={orders.error} retry={() => orders.refetch()} />
        ) : orders.data.data.length ? (
          <OrderTable orders={orders.data.data} />
        ) : (
          <Empty
            title="No orders match your filters"
            description="Try another reference, status or date range."
          />
        )}
        <div className="pagination">
          <span>
            {orders.data?.total
              ? `${(orders.data.page - 1) * orders.data.pageSize + 1}–${Math.min(orders.data.page * orders.data.pageSize, orders.data.total)} of ${orders.data.total} orders`
              : '0 orders'}
          </span>
          <div>
            <Button
              variant="outline"
              size="sm"
              disabled={!orders.data || orders.data.page <= 1}
              onClick={() => change({ page: String((orders.data?.page ?? 1) - 1) })}
            >
              <ChevronLeft size={15} />
              Previous
            </Button>
            <span>Page {orders.data?.page ?? 1}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={
                !orders.data || orders.data.page * orders.data.pageSize >= orders.data.total
              }
              onClick={() => change({ page: String((orders.data?.page ?? 1) + 1) })}
            >
              Next
              <ChevronRight size={15} />
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
