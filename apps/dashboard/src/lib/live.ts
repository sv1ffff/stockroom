import { createClient, Client } from 'graphql-ws';
import { useEffect, useRef, useState } from 'react';
import { apiUrl, session } from './api';

let client: Client | null = null;

/** One websocket per browser tab, authenticated with the same access token. */
export async function liveClient(): Promise<Client> {
  if (client) return client;
  const token = session.get()?.accessToken;
  const base = await apiUrl();
  const url = base.replace(/^http/, 'ws') + '/graphql';
  client = createClient({
    url,
    connectionParams: { authorization: token ? `Bearer ${token}` : '' },
    retryAttempts: 2,
  });
  return client;
}

export function resetLiveClient() {
  client?.dispose();
  client = null;
}

export type LiveMode = 'subscription' | 'polling';

/**
 * Keeps a screen fresh when an order is created.
 *
 * Where the API speaks graphql-ws (local, Docker) this is a real subscription.
 * On a host without websockets it falls back to polling the same query every
 * few seconds, so the screen still updates on its own. Add ?live=poll to the
 * URL to force the polling path.
 */
export function useLiveOrders(onEvent: () => void, intervalMs = 3000): LiveMode {
  const handler = useRef(onEvent);
  handler.current = onEvent;
  const [mode, setMode] = useState<LiveMode>('subscription');

  useEffect(() => {
    const forced =
      typeof window !== 'undefined' && window.location.search.includes('live=poll');
    let stopped = false;
    let stopPoll: (() => void) | undefined;
    let unsubscribe: (() => void) | undefined;
    let offConnected: (() => void) | undefined;

    const startPolling = () => {
      if (stopped || stopPoll) return;
      const id = window.setInterval(() => handler.current(), intervalMs);
      stopPoll = () => window.clearInterval(id);
      setMode('polling');
    };

    if (forced) {
      startPolling();
      return () => {
        stopped = true;
        stopPoll?.();
      };
    }

    // If the socket has not connected quickly, keep the screen fresh by polling.
    const guard = window.setTimeout(startPolling, 4000);

    void liveClient()
      .then((live) => {
        if (stopped) return;
        offConnected = live.on('connected', () => {
          window.clearTimeout(guard);
          stopPoll?.();
          stopPoll = undefined;
          setMode('subscription');
        });
        unsubscribe = live.subscribe(
          { query: `subscription { orderCreated { id } }` },
          {
            next: () => handler.current(),
            error: () => startPolling(),
            complete: () => startPolling(),
          },
        );
      })
      .catch(() => startPolling());

    return () => {
      stopped = true;
      window.clearTimeout(guard);
      stopPoll?.();
      offConnected?.();
      unsubscribe?.();
    };
  }, [intervalMs]);

  return mode;
}
