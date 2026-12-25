# How Stockroom works

Four walkthroughs: the one that has to be correct (taking stock), the one that has to be fast (the catalogue), the one that has to be live (subscriptions), and the one that has to be safe (auth and tenancy).

## 1. Placing an order

`createOrder` is the only place in the system that is allowed to reduce stock.

```
createOrder(input, idempotencyKey?)
  │
  ├─ merge duplicate variants, hash the payload (sha256)
  ├─ if idempotencyKey exists:
  │     same hash   → return the stored order (safe retry)
  │     other hash  → IDEMPOTENCY_CONFLICT
  │
  └─ BEGIN (ReadCommitted, 15 s timeout)
        UPDATE "Tenant" SET "orderSeq" = "orderSeq" + 1 RETURNING "orderSeq"   -- per-shop numbering
        SELECT … FROM "Variant" WHERE id IN (…) ORDER BY id FOR UPDATE         -- lock, deterministic order
        check every line has enough stock  → else OUT_OF_STOCK + shortages
        INSERT "Order", "OrderItem"…
        UPDATE "Variant" SET stockOnHand = balance - qty
        INSERT "StockMovement" (SALE, -qty, balanceAfter)
        INSERT "IdempotencyKey" (tenantId, key, hash, orderId)
     COMMIT
  │
  ├─ bump the catalogue cache version
  └─ publish order.created:<tenantId> and stock.changed:<tenantId>
```

Why it holds up:

- **Row locks, not optimistic retries.** The variant rows are locked in id order before the stock check, so two concurrent orders serialise on the same rows and the second one sees the post-commit balance. Locking in id order also removes the classic deadlock when two orders touch the same two variants in opposite order.
- **The check and the write are in the same transaction as the lock**, so nothing can slip in between "there are 3 left" and "take 1".
- **Idempotency is a unique constraint**, not a cache: `(tenantId, key)` is unique in Postgres. A racing duplicate fails the insert and the loser re-reads the winner's order.
- **The ledger and the balance move together.** A balance can always be re-derived by summing movements, and `balanceAfter` makes the history readable without a window function.

## 2. Reading the catalogue

`products` is the hottest read in the dashboard, so it is cached in Redis for 60 s.

```
key = catalog:<tenantId>:v<version>:<sha1(filter)>
```

- `version` comes from `catalog:version:<tenantId>`. Any write (`createProduct`, `updateProduct`, `addVariant`, `adjustStock`, `createOrder`, `updateOrderStatus`) does `INCR` on it.
- Because the version is part of the key, a write invalidates every cached page at once without scanning or deleting keys — the old entries simply age out of Redis on their TTL.
- Cached payloads are JSON, so dates come back as strings and are revived before GraphQL serialises them.
- `lowStockOnly` cannot be expressed in Prisma (it compares two columns), so that filter gets its product ids from one small SQL query and passes them to Prisma as `id IN (…)`.

## 3. Live updates

`@nestjs/graphql` subscriptions are backed by `RedisPubSub` (`src/redis/redis-pubsub.ts`):

- `publish(trigger, payload)` → `PUBLISH stockroom:events:<trigger>`.
- `subscribe(trigger, handler)` → a dedicated Redis connection (Redis forbids other commands on a connection in subscribe mode) subscribed to that channel.
- `asyncIterableIterator(trigger)` bridges the callback into the async iterator GraphQL expects, queueing values that arrive before the resolver pulls them.

Channels are namespaced per tenant (`order.created:<tenantId>`), so tenancy is enforced by the channel name, not by a filter that could leak.

The connection is authenticated with the same JWT: the GraphQL context factory reads `connectionParams.authorization` for websockets and the `Authorization` header for HTTP, and the same auth guard runs for subscriptions.

## 4. Auth, roles and tenancy

- `register` creates the shop and its owner in one call; passwords are bcrypt hashes.
- `login` looks the email up inside a shop (`shopSlug`) or across shops; if the email exists in more than one shop without a slug, it refuses instead of guessing.
- Access tokens are short-lived JWTs (`sub`, `tenantId`, `role`). Refresh tokens are random 48-byte strings, stored as SHA-256 hashes, single-use: presenting one revokes it and issues a new pair, so a stolen refresh token dies the next time the real client refreshes.
- Two guards run on every resolver: `GqlAuthGuard` (is there a user?) and `RolesGuard` (does the role allow it?), then `RateLimitGuard` for the Redis counter.
- Every service method takes `tenantId` as its first argument and every query filters on it. The e2e suite has a test that a second shop cannot read the first shop's order, and another that its order list is empty — tenancy is proven, not assumed.

## Design decisions worth defending

- **GraphQL over REST**: the dashboard needs a nested shape (orders with items and variant names) and live updates; one schema gives the client exactly what it renders, and subscriptions come from the same schema.
- **Prisma over a query builder**: migrations, relations and types are generated from one schema file; the two queries Prisma cannot express (column-to-column comparison, month grouping) are written as tagged `$queryRaw` calls next to the Prisma code.
- **Stock reserved at order time**: a shop that oversells loses customers; reserving on creation and restocking on cancellation is the simpler invariant, and the ledger records both directions.
