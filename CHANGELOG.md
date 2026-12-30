# Changelog

## 1.0.0 — 2026-12-30

First release. Running at https://stockroom.saiff.cyou with two seeded shops.

### What is here

- **Catalogue.** Products with variants, prices and per-variant stock thresholds, cached per tenant and filter for sixty seconds under a key that carries a version counter, so a write invalidates the cache in constant time.
- **Orders inside one transaction.** Variant rows are locked in id order before stock is checked, so two cashiers selling the last unit end with one committed order and one `OUT_OF_STOCK` instead of a negative balance.
- **A stock ledger.** `Variant.stockOnHand` is a running balance and `StockMovement` explains every change to it: sale, restock, adjustment, return, each with the balance after it.
- **Idempotent order creation.** A retried request with the same key returns the original order; the same key with a different payload is rejected.
- **Multi-tenant by construction.** Every shop's rows are scoped by tenant, the same email can hold accounts in more than one shop, and subscriptions are published on per-tenant channels so a shop never receives another shop's events.
- **Live dashboard.** A Next.js dashboard that updates over `graphql-ws` when an order or a stock change lands, with polling when websockets are blocked.
- **Auth.** JWT access tokens (15 minutes) with rotating refresh tokens stored as SHA-256 hashes, and owner/staff roles.

### Tests and CI

- 19 end-to-end tests in four suites against a real Postgres and a real Redis: auth and refresh rotation, catalogue caching and invalidation, orders including the concurrent-last-unit race, cancellation restocking, tenant isolation, and a `graphql-ws` client receiving an order created over HTTP.
- CI runs typecheck, build and the same suite on every push with Postgres and Redis as service containers.

### Known

- The five commits that let visitors into the demo shop were pushed with the same message. The change is one change; the history is untidy. Left as it is rather than rewritten.
