'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { session, Session } from '@/lib/api';
import { resetLiveClient } from '@/lib/live';
import { Icon } from './icons';

const NAV = [
  { href: '/dashboard/', label: 'Overview', icon: Icon.home },
  { href: '/orders/', label: 'Orders', icon: Icon.orders },
  { href: '/products/', label: 'Products', icon: Icon.box },
  { href: '/stock/', label: 'Stock', icon: Icon.stack },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [current, setCurrent] = useState<Session | null>(null);

  useEffect(() => {
    const value = session.get();
    if (!value) {
      router.replace('/login/');
      return;
    }
    setCurrent(value);
  }, [router]);

  const today = new Date().toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

  const signOut = () => {
    session.clear();
    resetLiveClient();
    router.replace('/login/');
  };

  return (
    <div className="min-h-screen bg-ink">
      {/* Desktop rail */}
      <aside className="fixed left-4 top-4 bottom-4 z-30 hidden w-16 flex-col items-center justify-between rounded-[26px] bg-panel py-5 md:flex">
        <div className="flex flex-col items-center gap-6">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-accent text-sm font-semibold text-white">
            S
          </span>
          <nav className="flex flex-col items-center gap-2">
            {NAV.map((item) => {
              const active = pathname.startsWith(item.href);
              const Glyph = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-label={item.label}
                  className={`flex h-11 w-11 items-center justify-center rounded-full transition ${
                    active ? 'bg-white text-black' : 'text-white/45 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Glyph className="h-5 w-5" />
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-3">
          <button
            onClick={signOut}
            aria-label="Sign out"
            className="flex h-11 w-11 items-center justify-center rounded-full text-white/40 transition hover:bg-white/5 hover:text-white"
          >
            <Icon.logout className="h-5 w-5" />
          </button>
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-panel-2 text-xs font-medium text-white/80">
            {(current?.name ?? 'S').slice(0, 1)}
          </span>
        </div>
      </aside>

      <div className="md:pl-24">
        <header className="flex items-center justify-between gap-3 px-4 pt-5 md:px-6">
          <div className="flex flex-1 items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-accent text-sm font-semibold md:hidden">
              S
            </span>
            <label className="flex h-10 w-full max-w-xs items-center gap-2 rounded-full bg-panel px-4 text-sm text-muted md:max-w-sm">
              <Icon.search className="h-4 w-4" />
              <input
                placeholder="Search orders, products…"
                className="w-full bg-transparent text-white placeholder:text-muted focus:outline-none"
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    const value = (event.target as HTMLInputElement).value.trim();
                    router.push(value ? `/orders/?q=${encodeURIComponent(value)}` : '/orders/');
                  }
                }}
              />
            </label>
          </div>

          <div className="hidden items-center gap-2 text-xs text-muted sm:flex">Today, {today}</div>

          <div className="flex items-center gap-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-panel text-white/60">
              <Icon.bell className="h-4 w-4" />
            </span>
            <span className="hidden h-10 items-center rounded-full bg-panel px-3 text-xs text-white/70 sm:flex">
              {current?.shop ?? ''}
            </span>
          </div>
        </header>

        <main className="px-4 pb-28 pt-5 md:px-6 md:pb-10">
          {current?.demo ? (
            <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line bg-panel px-4 py-3 text-xs text-muted">
              <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[11px] font-medium text-white">
                Demo shop
              </span>
              <span>
                You are looking at Nahas Lighting, the sample shop. The data is shared and can be reset.
              </span>
              <Link href="/login/" className="ml-auto text-white underline underline-offset-4">
                Sign in
              </Link>
            </div>
          ) : null}
          {children}
        </main>
      </div>

      {/* Mobile nav */}
      <nav className="fixed bottom-4 left-4 right-4 z-30 flex items-center justify-around rounded-[24px] bg-panel py-3 md:hidden">
        {NAV.map((item) => {
          const active = pathname.startsWith(item.href);
          const Glyph = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.label}
              className={`flex h-10 w-10 items-center justify-center rounded-full ${
                active ? 'bg-white text-black' : 'text-white/45'
              }`}
            >
              <Glyph className="h-5 w-5" />
            </Link>
          );
        })}
        <button
          onClick={signOut}
          aria-label="Sign out"
          className="flex h-10 w-10 items-center justify-center rounded-full text-white/45"
        >
          <Icon.logout className="h-5 w-5" />
        </button>
      </nav>
    </div>
  );
}
