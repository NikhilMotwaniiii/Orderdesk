'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  ClipboardList,
  Boxes,
  Plus,
  PackageCheck,
  Truck,
  PanelLeft,
  BookOpen,
  ChevronDown,
  Store,
  Activity,
} from 'lucide-react';
import { useState } from 'react';
import { useCapabilities, useDashboard } from '@/hooks/use-console';
import { cn } from '@/lib/utils';
const nav = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/orders', label: 'Orders', icon: ClipboardList },
  { href: '/inventory', label: 'Inventory', icon: Boxes },
];
export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [mobile, setMobile] = useState(false);
  const { data: config } = useCapabilities();
  const { data: dashboard } = useDashboard();
  return (
    <div className="app-shell">
      <aside className={cn('sidebar', mobile && 'sidebar-open')}>
        <Link className="brand" href="/" onClick={() => setMobile(false)}>
          <span className="brand-icon">
            <PackageCheck size={22} strokeWidth={1.8} />
          </span>
          orderdesk<span className="brand-period">.</span>
        </Link>
        <div className="workspace">
          <span className="workspace-icon">
            <Store size={18} />
          </span>
          <div>
            <strong>Commerce operations</strong>
            <span>Internal workspace</span>
          </div>
          <ChevronDown size={14} />
        </div>
        <p className="nav-caption">WORKSPACE</p>
        <nav aria-label="Main navigation">
          {nav.map((n) => (
            <Link
              onClick={() => setMobile(false)}
              href={n.href}
              key={n.href}
              className={cn(
                'nav-link',
                (path === n.href || (n.href !== '/' && path.startsWith(n.href))) && 'nav-active',
              )}
            >
              <n.icon size={18} />
              {n.label}
              {n.label === 'Orders' && dashboard && (
                <span className="nav-count">
                  {Object.values(dashboard.counts).reduce((a, b) => a + b, 0)}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <p className="nav-caption queue-caption">FULFILMENT</p>
        <nav aria-label="Fulfilment queues">
          <Link className="nav-link" href="/orders?status=PLACED">
            <PackageCheck size={18} />
            Awaiting packing<span className="nav-count">{dashboard?.counts.PLACED ?? '—'}</span>
          </Link>
          <Link className="nav-link" href="/orders?status=PACKED">
            <Truck size={18} />
            Ready to dispatch<span className="nav-count">{dashboard?.counts.PACKED ?? '—'}</span>
          </Link>
        </nav>
        <div className="sidebar-bottom">
          <div className="mode-box">
            <Activity size={16} />
            <div>
              <strong>
                {config?.mode === 'enhanced' ? 'Enhanced operations' : 'Assignment mode'}
              </strong>
              <p>
                {config?.mode === 'enhanced'
                  ? 'Extended workflow enabled'
                  : 'Core order workflow enabled'}
              </p>
            </div>
          </div>
          <a className="nav-link" href="/api/docs" target="_blank" rel="noreferrer">
            <BookOpen size={17} />
            API documentation
          </a>
          <div className="operator">
            <span>OD</span>
            <div>
              <strong>Store operations</strong>
              <p>Shared console · no sign-in</p>
            </div>
          </div>
        </div>
      </aside>
      <div className="main-wrap">
        <header className="app-header">
          <div className="header-location">
            <button
              aria-label="Toggle navigation"
              className="mobile-toggle"
              onClick={() => setMobile(!mobile)}
            >
              <PanelLeft size={20} />
            </button>
            <span>Workspace</span>
            <span className="header-slash">/</span>
            <strong>
              {path === '/orders/new'
                ? 'New order'
                : path.startsWith('/orders/')
                  ? 'Order details'
                  : path.startsWith('/orders')
                    ? 'Orders'
                    : path.startsWith('/inventory')
                      ? 'Inventory'
                      : 'Overview'}
            </strong>
          </div>
          <div className="header-right">
            <span className="environment-label">LOCAL WORKSPACE</span>
            <span className="avatar">OD</span>
          </div>
        </header>
        <main id="main-content">{children}</main>
        <footer className="app-footer">
          <span>Orderdesk · Commerce operations, in order.</span>
          <span>All amounts in INR · Times in your local timezone</span>
        </footer>
      </div>
    </div>
  );
}
export function NewOrderLink({ compact = false }: { compact?: boolean }) {
  return (
    <Link className={cn('button button-primary', compact && 'button-sm')} href="/orders/new">
      <Plus size={17} />
      New order
    </Link>
  );
}
