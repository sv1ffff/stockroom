const FALLBACK_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/**
 * The API URL is read at runtime from /config.json, so the same static build can
 * be pointed at a local API or a deployed one without rebuilding.
 */
let resolved: Promise<string> | null = null;

export function apiUrl(): Promise<string> {
  if (resolved) return resolved;
  resolved = fetch('/config.json', { cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : null))
    .then((config) => (config?.apiUrl ? String(config.apiUrl) : FALLBACK_URL))
    .catch(() => FALLBACK_URL);
  return resolved;
}

const ACCESS_KEY = 'stockroom.access';
const REFRESH_KEY = 'stockroom.refresh';

export interface Session {
  accessToken: string;
  refreshToken: string;
  name: string;
  shop: string;
  role: string;
  demo?: boolean;
}

export const session = {
  get(): Session | null {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(ACCESS_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  },
  set(value: Session) {
    window.localStorage.setItem(ACCESS_KEY, JSON.stringify(value));
    window.localStorage.setItem(REFRESH_KEY, value.refreshToken);
  },
  clear() {
    window.localStorage.removeItem(ACCESS_KEY);
    window.localStorage.removeItem(REFRESH_KEY);
  },
  refreshToken(): string | null {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(REFRESH_KEY);
  },
};

export class ApiError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

export async function gql<T = any>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const current = session.get();
  const base = await apiUrl();
  const response = await fetch(`${base}/graphql`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(current ? { authorization: `Bearer ${current.accessToken}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });

  const body = await response.json();
  if (body.errors?.length) {
    const error = body.errors[0];
    if (error.extensions?.code === 'UNAUTHENTICATED') {
      session.clear();
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
        window.location.href = '/login/';
      }
    }
    throw new ApiError(error.message, error.extensions?.code ?? 'UNKNOWN');
  }
  return body.data as T;
}

export const money = (cents: number, currency = 'EGP') =>
  new Intl.NumberFormat('en-EG', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format((cents ?? 0) / 100);

export const shortDate = (value: string) =>
  new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

export const monthLabel = (value: string) => {
  const [year, month] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-GB', { month: 'short' });
};
