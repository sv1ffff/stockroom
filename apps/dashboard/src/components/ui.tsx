'use client';

import { ReactNode } from 'react';

export function Card({
  children,
  className = '',
  white = false,
}: {
  children: ReactNode;
  className?: string;
  white?: boolean;
}) {
  return (
    <div
      className={[
        'rounded-[26px] p-5',
        white ? 'bg-white text-[#0b0b0f]' : 'bg-panel text-white',
        className,
      ].join(' ')}
    >
      {children}
    </div>
  );
}

export function Badge({ value, tone }: { value: string; tone: 'up' | 'down' | 'flat' }) {
  const styles = {
    up: 'bg-positive/15 text-positive',
    down: 'bg-negative/15 text-negative',
    flat: 'bg-white/10 text-white/70',
  }[tone];
  const arrow = tone === 'up' ? '↑' : tone === 'down' ? '↓' : '·';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${styles}`}>
      {arrow} {value}
    </span>
  );
}

const STATUS_STYLES: Record<string, string> = {
  PENDING: 'bg-tab-blue/15 text-tab-blue',
  CONFIRMED: 'bg-tab-orange/15 text-tab-orange',
  SHIPPED: 'bg-tab-yellow/15 text-tab-yellow',
  DELIVERED: 'bg-tab-green/15 text-tab-green',
  CANCELLED: 'bg-white/10 text-white/50',
};

const STATUS_LABELS: Record<string, string> = {
  PENDING: 'New',
  CONFIRMED: 'Awaiting',
  SHIPPED: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-[11px] font-medium ${STATUS_STYLES[status] ?? 'bg-white/10 text-white/60'}`}
    >
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="mb-4 flex items-baseline justify-between">
      <h2 className="text-[15px] font-medium text-white">{children}</h2>
      {hint ? <span className="text-[11px] text-muted">{hint}</span> : null}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-10 text-center text-sm text-muted">{children}</div>;
}

export function Spinner() {
  return (
    <div className="flex items-center gap-2 text-sm text-muted">
      <span className="h-3 w-3 animate-spin rounded-full border border-white/20 border-t-accent" />
      Loading
    </div>
  );
}
