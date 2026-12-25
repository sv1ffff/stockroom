import { createClient, Client } from 'graphql-ws';
import { API_URL, session } from './api';

let client: Client | null = null;

/** One websocket per browser tab, authenticated with the same access token. */
export function liveClient(): Client {
  if (client) return client;
  const token = session.get()?.accessToken;
  const url = API_URL.replace(/^http/, 'ws') + '/graphql';
  client = createClient({
    url,
    connectionParams: { authorization: token ? `Bearer ${token}` : '' },
    retryAttempts: 5,
  });
  return client;
}

export function resetLiveClient() {
  client?.dispose();
  client = null;
}
