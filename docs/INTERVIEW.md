# Eight questions this project invites

Short answers, the way I would give them.

**1. Two cashiers sell the last unit at the same time. What happens?**
Both transactions open, both try to lock the same variant row with `SELECT … FOR UPDATE`. The second one blocks until the first commits, then re-reads the balance inside its own transaction and sees zero, so it fails with `OUT_OF_STOCK` and the transaction rolls back — no order, no movement, no negative stock. There is an e2e test that fires both requests with `Promise.allSettled` and asserts exactly one succeeded.

**2. Why lock rows instead of using optimistic concurrency or a `CHECK (stock >= 0)` constraint?**
A check constraint would also stop negative stock, but it fails the whole transaction with a database error, and it would not tell the client which line was short. Optimistic locking (a version column) means retrying on conflict, which is worse under contention: the loser does the work twice. Row locks give the loser a clean, deterministic `OUT_OF_STOCK` with the shortages list, and they are cheap because the lock is held for microseconds inside a small transaction.

**3. What does Redis actually do here? Why not just Postgres?**
Three jobs. Cache: catalogue pages at ~2 ms instead of a join-heavy query on every keystroke. Rate limiting: a counter that is shared across API instances — an in-memory counter would let a user multiply their budget by the number of instances. Pub/sub: an event bus so an order created on instance A reaches a socket connected to instance B; a process-local emitter would only work with a single instance. None of them are data of record — if Redis is flushed, the system still answers correctly, only slower and without live events.

**4. How do you invalidate the cache without stale reads?**
The cache key contains a per-tenant version counter (`catalog:version:<tenantId>`). Writes `INCR` the counter; new reads build a new key, old entries expire on their TTL. No key scanning, no delete storms, and a write can never leave a stale page behind because the version it was written under is no longer current.

**5. How is idempotency implemented, and what breaks if two identical requests arrive at once?**
`(tenantId, idempotencyKey)` is a unique constraint in Postgres, and the row stores a hash of the request. A retry finds the row and returns the stored order; a different payload with the same key gets `IDEMPOTENCY_CONFLICT`. If both requests arrive simultaneously, both pass the pre-check, but the insert of the key inside the transaction makes the second one fail with a unique violation — it then re-reads the key row and returns the winner's order. The e2e suite covers the sequential case; the unique constraint is what makes the concurrent case safe.

**6. How is tenant isolation enforced?**
Every table that holds shop data has `tenantId`, and every service method takes it from the verified JWT, never from the request body. Queries filter on it, including the ones inside transactions. Two e2e tests prove it: another shop asking for an order id gets `NOT_FOUND`, and its order list comes back empty. Subscription channels are namespaced per tenant, so events cannot leak either.

**7. Why rotating refresh tokens, and what does the database store?**
A refresh token is a random 48-byte string; the database stores only its SHA-256 hash and an expiry. Using it revokes it and issues a new pair. So a stolen refresh token stops working as soon as the real client refreshes, and a database dump does not hand anyone a working token. The access token stays short-lived (15 min) so a leaked one expires quickly.

**8. Where would this break at ten times the load?**
The catalogue cache holds up; the write path is the limit. Every order takes a row lock on the tenant (`orderSeq`) — that serialises all order creation for one shop, which is fine for a small shop but would be the first bottleneck for a busy one; the fix is a separate sequence per tenant (`nextval` on a per-tenant sequence) or a UUID order number. Second: `dashboardStats` runs aggregates per request (cached 30 s); at scale those become materialised views refreshed on write. Third: subscriptions open one Redis connection per active subscription — that needs a shared connection with multiplexed channels, or a dedicated fan-out service.
