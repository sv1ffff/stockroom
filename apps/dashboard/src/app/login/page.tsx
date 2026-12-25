'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { gql, session } from '@/lib/api';
import { resetLiveClient } from '@/lib/live';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('owner@nahas.test');
  const [password, setPassword] = useState('stockroom123');
  const [shopSlug, setShopSlug] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (session.get()) router.replace('/dashboard/');
  }, [router]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await gql<{ login: any }>(
        `mutation Login($input: LoginInput!) {
          login(input: $input) {
            accessToken
            refreshToken
            user { name role tenant { name slug } }
          }
        }`,
        { input: { email, password, ...(shopSlug ? { shopSlug } : {}) } },
      );

      resetLiveClient();
      session.set({
        accessToken: data.login.accessToken,
        refreshToken: data.login.refreshToken,
        name: data.login.user.name,
        shop: data.login.user.tenant.name,
        role: data.login.user.role,
      });
      router.replace('/dashboard/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-4xl overflow-hidden rounded-[32px] bg-panel md:grid md:grid-cols-2">
        <div className="hidden flex-col justify-between bg-gradient-to-br from-accent/90 to-[#2a2a7a] p-10 md:flex">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/15 text-lg font-semibold">
            S
          </span>
          <div>
            <h1 className="text-3xl font-semibold leading-tight">
              Every unit counted.
              <br />
              Every order accounted for.
            </h1>
            <p className="mt-4 max-w-xs text-sm text-white/70">
              Stockroom keeps your shelf, your ledger and your order queue in one place, and updates the dashboard
              the moment something moves.
            </p>
          </div>
          <p className="text-xs text-white/50">NestJS · Postgres · Prisma · Redis · GraphQL</p>
        </div>

        <div className="p-8 sm:p-10">
          <h2 className="text-xl font-semibold">Sign in</h2>
          <p className="mt-1 text-sm text-muted">Use your shop account.</p>

          <form onSubmit={submit} className="mt-7 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs text-muted">Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-panel-2 px-3 text-sm text-white outline-none focus:border-accent"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs text-muted">Password</span>
              <input
                type="password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-panel-2 px-3 text-sm text-white outline-none focus:border-accent"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs text-muted">Shop handle (only if your email is in two shops)</span>
              <input
                value={shopSlug}
                onChange={(event) => setShopSlug(event.target.value)}
                placeholder="nahas-lighting"
                className="h-11 w-full rounded-xl border border-line bg-panel-2 px-3 text-sm text-white placeholder:text-muted/60 outline-none focus:border-accent"
              />
            </label>

            {error ? <p className="text-xs text-negative">{error}</p> : null}

            <button
              type="submit"
              disabled={busy}
              className="h-11 w-full rounded-xl bg-accent text-sm font-medium text-white transition hover:bg-accent-soft disabled:opacity-60"
            >
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="mt-6 rounded-xl border border-line bg-panel-2 p-3 text-[11px] leading-relaxed text-muted">
            Demo shop: <span className="text-white/80">owner@nahas.test</span> /{' '}
            <span className="text-white/80">stockroom123</span>
            <br />
            Staff login: <span className="text-white/80">staff@nahas.test</span> (read-only catalogue)
          </div>
        </div>
      </div>
    </div>
  );
}
