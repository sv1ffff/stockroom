'use client';

import { money, monthLabel } from '@/lib/api';

export function RevenueBars({ data }: { data: { month: string; revenueCents: number }[] }) {
  const max = Math.max(...data.map((point) => point.revenueCents), 1);
  const ticks = [max, max * 0.66, max * 0.33, 0];

  return (
    <div className="flex h-full gap-4">
      <div className="flex flex-col justify-between py-1 text-right text-[10px] text-muted">
        {ticks.map((tick, index) => (
          <span key={index}>{Math.round(tick / 1000)}k</span>
        ))}
      </div>

      <div className="relative flex-1">
        <div className="absolute inset-0 flex flex-col justify-between">
          {[0, 1, 2, 3].map((line) => (
            <div key={line} className="border-t border-white/[0.06]" />
          ))}
        </div>

        <div className="relative flex h-full items-end gap-2 sm:gap-3">
          {data.map((point) => {
            const height = Math.max((point.revenueCents / max) * 100, point.revenueCents > 0 ? 6 : 2);
            const isLatest = point === data[data.length - 1];
            return (
              <div key={point.month} className="group flex h-full flex-1 flex-col items-center justify-end gap-2">
                <div className="relative flex w-full flex-1 items-end">
                  <div
                    className={`w-full rounded-t-full transition-colors ${
                      isLatest ? 'bg-accent-soft' : 'bg-accent/80 group-hover:bg-accent'
                    }`}
                    style={{ height: `${height}%` }}
                  />
                  <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-white px-2 py-0.5 text-[10px] font-medium text-black group-hover:block">
                    {money(point.revenueCents)}
                  </span>
                </div>
                <span className="text-[10px] text-muted">{monthLabel(point.month)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const DONUT_COLORS = ['#5b5bf5', '#7c7cff', '#38bdf8', '#f59e0b', '#34d399', '#f472b6'];

export function CategoryDonut({
  data,
}: {
  data: { category: string; revenueCents: number; share: number }[];
}) {
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <svg viewBox="0 0 160 160" className="h-40 w-40 shrink-0 -rotate-90">
        <circle cx="80" cy="80" r={radius} fill="none" stroke="#1f1f26" strokeWidth="18" />
        {data.map((slice, index) => {
          const length = Math.max(slice.share, 0.005) * circumference;
          const dash = `${length} ${circumference - length}`;
          const element = (
            <circle
              key={slice.category}
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke={DONUT_COLORS[index % DONUT_COLORS.length]}
              strokeWidth="18"
              strokeDasharray={dash}
              strokeDashoffset={-offset}
              strokeLinecap="butt"
            />
          );
          offset += length;
          return element;
        })}
      </svg>

      <ul className="w-full space-y-2 text-xs">
        {data.map((slice, index) => (
          <li key={slice.category} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: DONUT_COLORS[index % DONUT_COLORS.length] }}
              />
              <span className="truncate text-white/80">{slice.category}</span>
            </span>
            <span className="shrink-0 text-muted">{Math.round(slice.share * 100)}%</span>
          </li>
        ))}
        {data.length === 0 ? <li className="text-muted">No sales yet</li> : null}
      </ul>
    </div>
  );
}

export function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  const points = values
    .map((value, index) => `${(index / Math.max(values.length - 1, 1)) * 100},${30 - (value / max) * 28}`)
    .join(' ');
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-8 w-full">
      <polyline points={points} fill="none" stroke="#5b5bf5" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
