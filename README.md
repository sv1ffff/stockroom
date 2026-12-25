# Stockroom

Inventory and orders for small shops: one API that owns stock, a ledger that explains every unit, and a dashboard that updates the moment something moves.

![Dashboard](docs/screenshots/dashboard.png)

**Live demo:** https://stockroom.saiff.cyou — sign in with `owner@nahas.test` / `stockroom123`.
The API behind it runs at https://stockroom-api-two.vercel.app (health: [/health](https://stockroom-api-two.vercel.app/health)).

## What it does

- **Catalogue** with products, variants, prices and per-variant stock thresholds.
- **Orders** that take stock inside a single transaction. Selling more than is on the shelf fails with `OUT_OF_STOCK` instead of going negative.
- **Stock ledger**: every balance change is a row (sale, restock, adjustment, return) with the balance after it, so the number on the shelf can always be explained.
- **Idempotent order creation**: a retried request with the same key returns the original order; a reused key with a different payload is rejected.
- **Multi-tenant**: every shop's data is scoped by tenant, and the same email can hold accounts in more than one shop.
- **Live dashboard**: new orders and stock changes arrive over GraphQL subscriptions.

## Stack

| Layer | Choice |
| --- | --- |
| API | NestJS 11 (TypeScript), Apollo GraphQL (code-first), graphql-ws subscriptions |
| Data | PostgreSQL 16 + Prisma ORM (migrations, relations, raw SQL where Prisma cannot express the query) |
| Cache / bus | Redis 7 — catalogue cache, rate limiting, pub/sub for subscriptions |
| Auth | JWT access tokens (15 min) + rotating refresh tokens stored as SHA-256 hashes, owner/staff roles |
| Dashboard | Next.js 15 (App Router, static export), React 19, TypeScript, Tailwind 4 |
| Runtime | Docker Compose: Postgres, Redis, API, dashboard |

## Architecture

```
dashboard (Next.js)                 API (NestJS)
  ├─ GraphQL over HTTP  ──────────► resolvers ── guards: auth → roles → rate limit
  └─ graphql-ws ──────────────────► subscriptions
                                        │
                     ┌──────────────────┼───────────────────┐
                     ▼                  ▼                   ▼
                 Postgres            Redis                Redis
             (Prisma, txns,     cache + rate limits    pub/sub fan-out
              FOR UPDATE locks)   + version counters    between instances
```

Redis is used for three things, each for a reason:

1. **Catalogue cache.** Product pages are the hottest read. Lists are cached per tenant and filter for 60 s under a key that carries a per-tenant version counter. A write bumps the counter instead of walking the cache, so invalidation is O(1) and no stale page survives a write.
2. **Rate limiting.** A fixed-window counter in Redis, keyed by user and resolver. Login, register and order creation have their own buckets, so a burst of orders cannot lock a cashier out of reading the catalogue. Because the counter lives in Redis, the limit holds across API instances.
3. **Pub/sub for subscriptions.** Each API instance subscribes to per-tenant channels (`order.created:<tenantId>`, `stock.changed:<tenantId>`). An order created on instance A reaches a dashboard connected to instance B, and a shop can never receive another shop's events.

### Data model

```
Tenant ─┬─ User (OWNER | STAFF)
        ├─ Product ── Variant ──┬─ OrderItem ── Order
        │                       └─ StockMovement
        └─ IdempotencyKey
```

`Variant.stockOnHand` is a running balance; `StockMovement` is the ledger that produced it. Order creation locks the variant rows (`SELECT … FOR UPDATE`, ordered by id) before checking stock, which is what makes two cashiers selling the last unit safe: one commits, the other gets `OUT_OF_STOCK`.

## Run it

```bash
docker compose up --build
```

That starts Postgres, Redis, applies migrations, seeds demo data, then serves:

- API + GraphQL sandbox: http://localhost:4000/graphql
- Health: http://localhost:4000/health
- Dashboard: http://localhost:3000

Demo accounts (seeded):

| Shop | Email | Password | Role |
| --- | --- | --- | --- |
| Nahas Lighting | owner@nahas.test | stockroom123 | owner |
| Nahas Lighting | staff@nahas.test | stockroom123 | staff (read-only catalogue) |
| Cairo Coffee Roasters | owner@cairocoffee.test | stockroom123 | owner |

Without Docker:

```bash
cd apps/api
cp .env.example .env          # point DATABASE_URL and REDIS_URL at your services
npm install
npx prisma migrate deploy
npm run seed
npm run start:dev
```

## Tests

```bash
cd apps/api
npm run test:e2e
```

19 end-to-end tests across four suites, run against a real Postgres and a real Redis:

- **auth** — registration, wrong password, refresh rotation (the old token stops working), logout, unauthenticated access, staff blocked from catalogue writes.
- **catalogue** — create with variants and opening movements, the second page read served from the Redis cache, cache invalidation on write, search and low-stock filters.
- **orders** — stock taken with a `SALE` movement, `OUT_OF_STOCK`, idempotent retry returning the same order, key reuse with a different payload rejected, cancellation restocking, illegal status jumps rejected, tenant isolation, and two simultaneous orders for the last unit where exactly one wins.
- **subscriptions** — a `graphql-ws` client receives the order created over HTTP, through the Redis pub/sub bridge.

CI (`.github/workflows/ci.yml`) runs typecheck, build and the same suite on every push, with Postgres and Redis as service containers.

## Measured performance

From `node scripts/bench.mjs http://localhost:4000 100` (200 requests, local Postgres and Redis, single API instance):

| Path | p50 | p95 | min | max |
| --- | --- | --- | --- | --- |
| Catalogue read (Redis cached) | 2.2 ms | 5.0 ms | 1.3 ms | 7.7 ms |
| Create order (Postgres transaction, 1 line) | 6.1 ms | 10.3 ms | 5.2 ms | 13.7 ms |

The script creates its own shop, warms the cache, then measures. Numbers are machine-dependent — run it yourself rather than trusting this table.

## API surface

Queries: `me`, `products`, `product`, `orders`, `order`, `stockLevels`, `stockMovements`, `dashboardStats`.
Mutations: `register`, `login`, `refresh`, `logout`, `createProduct`, `updateProduct`, `addVariant`, `adjustStock`, `createOrder`, `updateOrderStatus`.
Subscriptions: `orderCreated`, `orderUpdated`, `stockChanged`.

Example — create an order that takes two units, safely retryable:

```graphql
mutation {
  createOrder(
    idempotencyKey: "checkout-9f2c"
    input: {
      customerName: "Nour Customer"
      customerPhone: "01012345678"
      items: [{ variantId: "…", quantity: 2 }]
    }
  ) { number status totalCents items { variantSku quantity } }
}
```

Errors carry a stable code in `extensions.code`: `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION`, `OUT_OF_STOCK` (with a `shortages` list), `IDEMPOTENCY_CONFLICT`, `INVALID_TRANSITION`, `RATE_LIMITED`.

## Screenshots

| Orders | Stock |
| --- | --- |
| ![Orders](docs/screenshots/orders.png) | ![Stock](docs/screenshots/stock.png) |

| Products | Mobile |
| --- | --- |
| ![Products](docs/screenshots/products.png) | ![Mobile](docs/screenshots/dashboard-mobile.png) |

## Deploy

The demo above runs on free tiers, with the API as a serverless function:

| Piece | Where | Notes |
| --- | --- | --- |
| Postgres | Neon | `prisma migrate deploy` + `npm run seed` once |
| Redis | Upstash | TLS URL (`rediss://…`) |
| API | Vercel (`apps/api`) | `api/index.js` mounts the Nest app on Express per cold start |
| Dashboard | Cloudflare Pages | static export, API URL read from `/config.json` |

```bash
cd apps/api
vercel link --project stockroom-api
vercel env add DATABASE_URL production   # same for REDIS_URL and the two JWT secrets
vercel deploy --prod
```

**Subscriptions on a serverless host:** `graphql-ws` needs a long-lived connection, which a
serverless function does not hold, so the deployed demo keeps the same screens live by polling
every three seconds (`useLiveOrders` in `apps/dashboard/src/lib/live.ts`). The real subscription
path — Redis pub/sub to `graphql-ws` — is what runs locally and in Docker, and the e2e suite
covers it. Add `?live=poll` to any dashboard URL to force the polling path.

Render's free web service now asks for a card at creation, so it is not part of this setup.

## Notes and limits

- Stock is reserved when the order is created, not when it ships; cancelling an order returns it with a `RETURN` movement.
- Access tokens carry the role, so a role change takes effect on the next sign-in.
- The dashboard is a static export: it talks to the API directly from the browser, which is why the API allows CORS.
- On the Vercel demo the live feed polls instead of holding a websocket; see [Deploy](#deploy).
- `prisma/seed.ts` is deterministic — the same demo data every run.

See [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md) for the request walkthroughs and [docs/INTERVIEW.md](docs/INTERVIEW.md) for the questions this project invites.
