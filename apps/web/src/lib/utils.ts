import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
export const money = (value: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(value / 100);
export const timestamp = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
export const statusLabel = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
export function dateRange(preset: string, from?: string, to?: string) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  if (preset === 'today') return { from: start.toISOString(), to: end.toISOString() };
  if (preset === 'yesterday') {
    end.setTime(start.getTime());
    start.setDate(start.getDate() - 1);
    return { from: start.toISOString(), to: end.toISOString() };
  }
  if (preset === '7' || preset === '30') {
    start.setDate(start.getDate() - (Number(preset) - 1));
    return { from: start.toISOString(), to: end.toISOString() };
  }
  if (preset === 'custom' && from && to) {
    const a = new Date(`${from}T00:00:00`),
      b = new Date(`${to}T00:00:00`);
    b.setDate(b.getDate() + 1);
    if (!Number.isNaN(a.getTime()) && !Number.isNaN(b.getTime()))
      return { from: a.toISOString(), to: b.toISOString() };
  }
  return {};
}
