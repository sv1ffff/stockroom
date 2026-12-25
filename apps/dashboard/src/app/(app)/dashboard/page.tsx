'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { gql, money, shortDate, session } from '@/lib/api';
import { liveClient } from '@/lib/live';
import { Badge, Card, Empty, SectionTitle, Spinner, StatusPill } from '@/components/ui';
import { CategoryDonut, RevenueBars } from '@/components/charts';
import { Icon } from '@/components/icons';

interface Stats {
  revenueCents: number;
  revenueChangePct: number;
  ordersThisMonth: number;
  ordersTotal: number;
  products: number;
  lowStockVariants: number;
  customers: number;
  revenueByMonth: { month: string; revenueCents: number; orders: number }[];
  salesByCategory: { category: string; revenueCents: number; share: number }[];
  ordersByStatus: { status: string; count: number }[];
}

const DASHBOARD = `query Dashboard {
  dashboardStats {
    revenueCents
    revenueChangePct
    ordersThisMonth
    ordersTotal
    products
    lowStockVariants
    customers
    revenueByMonth { month revenueCents orders }
    salesByCategory { category revenueCents share }
    ordersByStatus { status count }
  }
  orders(filter: { take: 6 }) {
    totalCount
    nodes { id number customerName customerPhone status totalCents createdAt items { variantName quantity } }
  }
  products(filter: { take: 5 }) {
    nodes { id name totalStock priceFrom variants { sku stockOnHand lowStock } }
  }
}`;

export default function DashboardPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState<any[]>([]);
  const me = useMemo(() => (typeof window === 'undefined' ? null : session.get()), []);

  useEffect(() => {
    gql(DASHBOARD)
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  // Live orders straight from the GraphQL subscription.
  useEffect(() => {
    if (!me) return;
    let dispose: (() => void) | undefined;
    void liveClient().then((client) =>
      client.subscribe(
        { query: `subscription { orderCreated { id number customerName totalCents status } }` },
        {
          next: (value: any) => {
            const order = value.data?.orderCreated;
            if (order) setLive((current) => [order, ...current].slice(0, 4));
          },
          error: () => undefined,
          complete: () => undefined,
        },
      ),
    );
    return () => dispose?.();
  }, [me]);

  if (error) {
    return <div className="rounded-2xl border border-negative/30 bg-negative/10 p-4 text-sm text-negative">{error}</div>;
  }

  if (!data) return <Spinner />;

  const stats: Stats = data.dashboardStats;
  const statusCount = (status: string) =>
    stats.ordersByStatus.find((row) => row.status === status)?.count ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold sm:text-[28px]">
            Hello, {me?.name?.split(' ')[0] ?? 'there'}!
            <svg viewBox="0 0 24 24" className="h-6 w-6 text-tab-yellow" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M7 11V6.5a1.5 1.5 0 0 1 3 0V11m0 0V5a1.5 1.5 0 0 1 3 0v6m0 0V6a1.5 1.5 0 0 1 3 0v7.5c0 3.5-2.5 6.5-6 6.5s-6-2.5-6-6c0-1.2.4-2.2 1-3l1.5-2" />
            </svg>
          </h1>
          <p className="mt-1 text-sm text-muted">This is what&apos;s happening in your store this month.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex h-10 items-center gap-2 rounded-full bg-panel px-4 text-xs text-white/70">
            This month
            <span className="text-muted">▾</span>
          </span>
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-panel text-white/50">
            <Icon.chart className="h-4 w-4" />
          </span>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-12">
        <Card white className="xl:col-span-3">
          <div className="flex items-start justify-between">
            <span className="text-xs font-medium text-black/60">Total revenue</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-white">
              <Icon.arrow className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-6 text-3xl font-semibold tracking-tight">{money(stats.revenueCents)}</p>
          <div className="mt-2 flex items-center gap-2 text-[11px] text-black/50">
            <Badge value={`${stats.revenueChangePct}%`} tone={stats.revenueChangePct >= 0 ? 'up' : 'down'} />
            <span>vs last month</span>
          </div>
        </Card>

        <Card className="xl:col-span-3">
          <div className="flex items-start justify-between">
            <span className="text-xs text-muted">Total orders</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/5 text-white/60">
              <Icon.arrow className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-6 text-3xl font-semibold tracking-tight">{stats.ordersThisMonth}</p>
          <div className="mt-2 flex items-center gap-2 text-[11px] text-muted">
            <Badge value={`${statusCount('PENDING')} new`} tone="flat" />
            <span>this month</span>
          </div>
        </Card>

        <Card className="xl:col-span-6 xl:row-span-2">
          <SectionTitle hint="This month">Revenue</SectionTitle>
          <div className="h-56">
            <RevenueBars data={stats.revenueByMonth} />
          </div>
        </Card>

        <Card className="xl:col-span-3">
          <div className="flex items-start justify-between">
            <span className="text-xs text-muted">Low stock</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/5 text-white/60">
              <Icon.arrow className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-6 text-3xl font-semibold tracking-tight">{stats.lowStockVariants}</p>
          <div className="mt-2 text-[11px] text-muted">
            <Link href="/stock/" className="text-accent-soft hover:underline">
              Review the stock board →
            </Link>
          </div>
        </Card>

        <Card className="xl:col-span-3">
          <div className="flex items-start justify-between">
            <span className="text-xs text-muted">Customers</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/5 text-white/60">
              <Icon.arrow className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-6 text-3xl font-semibold tracking-tight">{stats.customers}</p>
          <p className="mt-2 text-[11px] text-muted">{stats.products} products in the catalogue</p>
        </Card>

        <Card className="xl:col-span-5">
          <SectionTitle hint="All time">Sales by category</SectionTitle>
          <CategoryDonut data={stats.salesByCategory} />
          <div className="mt-5 flex items-center justify-between border-t border-line pt-3 text-[11px] text-muted">
            <span>
              Top category:{' '}
              <span className="text-white/80">{stats.salesByCategory[0]?.category ?? '—'}</span>
            </span>
            <span>{stats.ordersTotal} orders all time</span>
          </div>
        </Card>

        <Card className="xl:col-span-7">
          <SectionTitle hint={`${data.orders.totalCount} orders`}>Latest orders</SectionTitle>
          <div className="space-y-2">
            {data.orders.nodes.map((order: any) => (
              <div
                key={order.id}
                className="flex items-center justify-between gap-3 rounded-2xl bg-panel-2 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm text-white">#{order.number} · {order.customerName}</p>
                  <p className="truncate text-[11px] text-muted">
                    {order.items.map((item: any) => `${item.quantity}× ${item.variantName}`).join(', ')}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-sm text-white/80">{money(order.totalCents)}</span>
                  <StatusPill status={order.status} />
                </div>
              </div>
            ))}
            {data.orders.nodes.length === 0 ? <Empty>No orders yet.</Empty> : null}
          </div>
        </Card>

        <Card className="xl:col-span-12">
          <SectionTitle hint="live · GraphQL subscription">Order stream</SectionTitle>
          {live.length === 0 ? (
            <p className="text-xs text-muted">
              Waiting for a new order… open this page in two tabs and create an order in one of them.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {live.map((order) => (
                <div key={order.id} className="rounded-2xl bg-accent/15 px-3 py-2 text-xs text-accent-soft">
                  #{order.number} · {order.customerName} · {money(order.totalCents)}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <p className="pt-1 text-[11px] text-muted">
        Newest order: {data.orders.nodes[0] ? shortDate(data.orders.nodes[0].createdAt) : '—'}
      </p>
    </div>
  );
}
