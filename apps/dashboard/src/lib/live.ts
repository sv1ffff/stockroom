import { createClient, Client } from 'graphql-ws';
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
    retryAttempts: 5,
  });
  return client;
}

export function resetLiveClient() {
  client?.dispose();
  client = null;
}
