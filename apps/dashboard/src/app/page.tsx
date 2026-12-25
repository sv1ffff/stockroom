'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { session } from '@/lib/api';

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    router.replace(session.get() ? '/dashboard/' : '/login/');
  }, [router]);

  return <div className="flex h-screen items-center justify-center text-muted">Loading…</div>;
}
