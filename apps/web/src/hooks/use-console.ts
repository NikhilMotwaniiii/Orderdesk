'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { Capabilities, Dashboard, OrderDetail, Product } from '@orderdesk/contracts';
export const useCapabilities = () =>
  useQuery({ queryKey: ['config'], queryFn: () => api<Capabilities>('/config'), staleTime: 60000 });
export const useProducts = () =>
  useQuery({ queryKey: ['products'], queryFn: () => api<Product[]>('/products') });
export const useDashboard = () =>
  useQuery({ queryKey: ['dashboard'], queryFn: () => api<Dashboard>('/orders/summary') });
export const useOrder = (id: string) =>
  useQuery({ queryKey: ['order', id], queryFn: () => api<OrderDetail>(`/orders/${id}`) });
export function useRefresh() {
  const client = useQueryClient();
  return () =>
    Promise.all(
      ['products', 'orders', 'dashboard', 'order', 'movements'].map((key) =>
        client.invalidateQueries({ queryKey: [key] }),
      ),
    );
}
