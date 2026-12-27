'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { session } from '@/lib/api';
import { enterDemoShop } from '@/lib/demo';

export default function Home() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;

    if (session.get()) {
      router.replace('/dashboard/');
      return;
    }

    enterDemoShop()
      .then(() => {
        if (alive) router.replace('/dashboard/');
      })
      .catch(() => {
        if (alive) {
          setFailed(true);
          router.replace('/login/');
        }
      });

    return () => {
      alive = false;
    };
  }, [router]);

  return (
    <div className="flex h-screen items-center justify-center text-muted">
      {failed ? 'Opening the sign-in page…' : 'Opening the demo shop…'}
    </div>
  );
}
