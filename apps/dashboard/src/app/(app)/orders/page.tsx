'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { gql, money, shortDate } from '@/lib/api';
import { liveClient } from '@/lib/live';
import { Card, Empty, Spinner, StatusPill } from '@/components/ui';
import { Icon } from '@/components/icons';

const ORDERS = `query Orders($filter: OrderFilterInput) {
  orders(filter: $filter) {
    totalCount
    countsByStatus { status count }
    nodes {
      id number customerName customerPhone paymentMethod status totalCents createdAt
      items { variantSku variantName quantity unitPriceCents }
    }
  }
}`;

const TABS = [
  { status: 'PENDING', label: 'New orders', tone: 'bg-tab-blue' },
  { status: 'CONFIRMED', label: 'Awaiting accepting', tone: 'bg-tab-orange' },
  { status: 'SHIPPED', label: 'On the way', tone: 'bg-tab-yellow' },
  { status: 'DELIVERED', label: 'Delivered', tone: 'bg-tab-green' },
];

const PAGE_SIZE = 10;

export default function OrdersPage() {
  const [status, setStatus] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [payment, setPayment] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [bump, setBump] = useState(0);

  const load = useCallback(async () => {
    try {
      const result = await gql(ORDERS, {
        filter: { status, search: search || null, take: PAGE_SIZE, skip: page * PAGE_SIZE },
      });
      setData(result.orders);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [status, search, page]);

  useEffect(() => {
    void load();
  }, [load, bump]);

  useEffect(() => {
    let dispose: (() => void) | undefined;
    void liveClient().then((client) =>
      client.subscribe(
        { query: `subscription { orderCreated { id number } }` },
        { next: () => setBump((value) => value + 1), error: () => undefined, complete: () => undefined },
      ),
    );
    return () => dispose?.();
  }, []);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    (data?.countsByStatus ?? []).forEach((row: any) => map.set(row.status, row.count));
    return map;
  }, [data]);

  const rows = (data?.nodes ?? []).filter((order: any) => !payment || order.paymentMethod === payment);
  const pages = Math.max(1, Math.ceil((data?.totalCount ?? 0) / PAGE_SIZE));

  const exportCsv = () => {
    const header = 'order,customer,phone,payment,status,total,date\n';
    const body = rows
      .map((order: any) =>
        [
          order.number,
          `"${order.customerName}"`,
          order.customerPhone,
          order.paymentMethod,
          order.status,
          (order.totalCents / 100).toFixed(2),
          new Date(order.createdAt).toISOString(),
        ].join(','),
      )
      .join('\n');
    const url = URL.createObjectURL(new Blob([header + body], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'stockroom-orders.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Order list</h1>
        <div className="flex items-center gap-2">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-panel text-white/50">
            <Icon.settings className="h-4 w-4" />
          </span>
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-panel text-white/50">
            <Icon.bell className="h-4 w-4" />
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {TABS.map((tab) => {
          const active = status === tab.status;
          return (
            <button
              key={tab.status}
              onClick={() => {
                setStatus(active ? null : tab.status);
                setPage(0);
              }}
              className={`rounded-[22px] p-4 text-left transition ${tab.tone} ${
                active ? 'ring-2 ring-white/70' : 'opacity-95 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-black/70">{tab.label}</span>
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/15 text-black/70">
                  <Icon.arrow className="h-3 w-3" />
                </span>
              </div>
              <p className="mt-3 text-2xl font-semibold text-black">{counts.get(tab.status) ?? 0}</p>
              <p className="text-[10px] text-black/60">orders</p>
            </button>
          );
        })}
      </div>

      <Card className="!p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
          <label className="flex h-10 min-w-[180px] flex-1 items-center gap-2 rounded-full bg-panel-2 px-4 text-sm text-muted">
            <Icon.search className="h-4 w-4" />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
              placeholder="Search order, customer or phone"
              className="w-full bg-transparent text-white placeholder:text-muted/70 focus:outline-none"
            />
          </label>

          <span className="text-xs text-muted">{data?.totalCount ?? 0} orders</span>

          <button
            onClick={exportCsv}
            className="flex h-10 items-center gap-2 rounded-full bg-panel-2 px-4 text-xs text-white/70 hover:text-white"
          >
            <Icon.download className="h-4 w-4" /> Export
          </button>

          <button
            onClick={() => setShowForm(true)}
            className="flex h-10 items-center gap-2 rounded-full bg-white px-4 text-xs font-medium text-black"
          >
            <Icon.plus className="h-4 w-4" /> Add order
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {status ? (
              <Chip label={TABS.find((tab) => tab.status === status)?.label ?? status} onClear={() => setStatus(null)} />
            ) : null}
            {payment ? <Chip label={payment} onClear={() => setPayment(null)} /> : null}
            {!status && !payment ? <span className="text-[11px] text-muted">All orders</span> : null}
          </div>

          <div className="flex items-center gap-2 text-xs text-muted">
            <button
              onClick={() => setPage((value) => Math.max(0, value - 1))}
              disabled={page === 0}
              className="h-8 w-8 rounded-full bg-panel-2 text-white/70 disabled:opacity-30"
            >
              ‹
            </button>
            <span>
              {page + 1} of {pages}
            </span>
            <button
              onClick={() => setPage((value) => Math.min(pages - 1, value + 1))}
              disabled={page >= pages - 1}
              className="h-8 w-8 rounded-full bg-panel-2 text-white/70 disabled:opacity-30"
            >
              ›
            </button>
          </div>
        </div>

        {error ? <div className="p-4 text-sm text-negative">{error}</div> : null}
        {!data ? (
          <div className="p-4">
            <Spinner />
          </div>
        ) : null}

        {data ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="text-[10px] uppercase tracking-wide text-muted">
                  <th className="w-10 px-4 py-3">
                    <input type="checkbox" className="accent-accent" aria-label="Select all" />
                  </th>
                  <th className="px-2 py-3">Order number</th>
                  <th className="px-2 py-3">Customer</th>
                  <th className="px-2 py-3">Items</th>
                  <th className="px-2 py-3">Price</th>
                  <th className="px-2 py-3">Date</th>
                  <th className="px-2 py-3">Payment</th>
                  <th className="px-2 py-3">Status</th>
                  <th className="px-2 py-3" />
                </tr>
              </thead>
              <tbody>
                {rows.map((order: any) => (
                  <tr key={order.id} className="border-t border-line/70 hover:bg-panel-2/60">
                    <td className="px-4 py-3">
                      <input type="checkbox" className="accent-accent" aria-label={`Select ${order.number}`} />
                    </td>
                    <td className="px-2 py-3 font-medium">#{order.number}</td>
                    <td className="px-2 py-3">
                      <p className="text-white/90">{order.customerName}</p>
                      <p className="text-[11px] text-muted">{order.customerPhone}</p>
                    </td>
                    <td className="px-2 py-3 text-[12px] text-white/70">
                      {order.items.map((item: any) => `${item.quantity}× ${item.variantName}`).join(', ')}
                    </td>
                    <td className="px-2 py-3">{money(order.totalCents)}</td>
                    <td className="px-2 py-3 text-white/70">{shortDate(order.createdAt)}</td>
                    <td className="px-2 py-3">
                      <button
                        onClick={() => setPayment(order.paymentMethod)}
                        className="rounded-full bg-panel-2 px-3 py-1 text-[11px] capitalize text-white/70"
                      >
                        {order.paymentMethod}
                      </button>
                    </td>
                    <td className="px-2 py-3">
                      <StatusPill status={order.status} />
                    </td>
                    <td className="px-2 py-3 text-right text-muted">···</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 ? <Empty>No orders match these filters.</Empty> : null}
          </div>
        ) : null}
      </Card>

      {showForm ? (
        <NewOrderDialog
          onClose={() => setShowForm(false)}
          onCreated={() => {
            setShowForm(false);
            setBump((value) => value + 1);
          }}
        />
      ) : null}
    </div>
  );
}

function Chip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="flex items-center gap-2 rounded-full bg-panel-2 px-3 py-1 text-[11px] text-white/75">
      {label}
      <button onClick={onClear} className="text-muted hover:text-white" aria-label={`Clear ${label}`}>
        ×
      </button>
    </span>
  );
}

function NewOrderDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [variants, setVariants] = useState<any[]>([]);
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    gql(`{ products(filter: { take: 50 }) { nodes { name variants { id name sku stockOnHand priceCents } } } }`)
      .then((data: any) => {
        const flat = data.products.nodes.flatMap((product: any) =>
          product.variants.map((variant: any) => ({ ...variant, label: `${product.name} · ${variant.name}` })),
        );
        setVariants(flat);
        setVariantId(flat[0]?.id ?? '');
      })
      .catch((err) => setError(err.message));
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await gql(`mutation Create($input: CreateOrderInput!) { createOrder(input: $input) { id number } }`, {
        input: { customerName, customerPhone, items: [{ variantId, quantity }] },
      });
      onCreated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <form
        onClick={(event) => event.stopPropagation()}
        onSubmit={submit}
        className="w-full max-w-md space-y-3 rounded-[26px] bg-panel p-6"
      >
        <h2 className="text-lg font-semibold">New order</h2>

        <label className="block">
          <span className="mb-1 block text-xs text-muted">Variant</span>
          <select
            value={variantId}
            onChange={(event) => setVariantId(event.target.value)}
            className="h-11 w-full rounded-xl border border-line bg-panel-2 px-3 text-sm text-white"
          >
            {variants.map((variant) => (
              <option key={variant.id} value={variant.id}>
                {variant.label} — {variant.stockOnHand} in stock
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-xs text-muted">Quantity</span>
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(event) => setQuantity(Number(event.target.value))}
              className="h-11 w-full rounded-xl border border-line bg-panel-2 px-3 text-sm text-white"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted">Phone</span>
            <input
              required
              value={customerPhone}
              onChange={(event) => setCustomerPhone(event.target.value)}
              placeholder="01012345678"
              className="h-11 w-full rounded-xl border border-line bg-panel-2 px-3 text-sm text-white placeholder:text-muted/60"
            />
          </label>
        </div>

        <label className="block">
          <span className="mb-1 block text-xs text-muted">Customer name</span>
          <input
            required
            value={customerName}
            onChange={(event) => setCustomerName(event.target.value)}
            className="h-11 w-full rounded-xl border border-line bg-panel-2 px-3 text-sm text-white"
          />
        </label>

        {error ? <p className="text-xs text-negative">{error}</p> : null}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="h-10 rounded-full bg-panel-2 px-4 text-xs text-white/70">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !variantId}
            className="h-10 rounded-full bg-accent px-4 text-xs font-medium text-white disabled:opacity-60"
          >
            {busy ? 'Placing…' : 'Place order'}
          </button>
        </div>
      </form>
    </div>
  );
}
