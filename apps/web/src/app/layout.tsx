import type { Metadata } from 'next';
import { QueryProvider } from '@/providers/query-provider';
import { AppShell } from '@/components/layout/app-shell';
import './globals.css';
import './polish.css';
export const metadata: Metadata = {
  title: 'Orderdesk · Commerce operations',
  description: 'Inventory-aware phone order management and fulfilment.',
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        <QueryProvider>
          <AppShell>{children}</AppShell>
        </QueryProvider>
      </body>
    </html>
  );
}
