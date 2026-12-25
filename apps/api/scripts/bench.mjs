#!/usr/bin/env node
/**
 * Measures the two paths that matter: a cached catalogue read and an order that
 * takes stock. Everything the README quotes comes from this script.
 *
 *   node scripts/bench.mjs [baseUrl] [iterations]
 */
const BASE = process.argv[2] ?? process.env.API_URL ?? 'http://localhost:4000';
const ITERATIONS = Number(process.argv[3] ?? 200);

const post = async (query, variables = {}, token) => {
  const response = await fetch(`${BASE}/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ query, variables }),
  });
  const body = await response.json();
  if (body.errors?.length) throw new Error(body.errors[0].message);
  return body.data;
};

const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};

const stats = (values) => ({
  p50: percentile(values, 50).toFixed(1),
  p95: percentile(values, 95).toFixed(1),
  min: Math.min(...values).toFixed(1),
  max: Math.max(...values).toFixed(1),
});

const time = async (fn) => {
  const started = process.hrtime.bigint();
  await fn();
  return Number(process.hrtime.bigint() - started) / 1e6;
};

const main = async () => {
  const slug = `bench-${Date.now()}`;
  const register = await post(
    `mutation($input: RegisterInput!) { register(input: $input) { accessToken } }`,
    { input: { shopName: 'Bench Shop', shopSlug: slug, ownerName: 'Bench', email: `bench@${slug}.test`, password: 'bench-secret-1' } },
  );
  const token = register.register.accessToken;

  const product = await post(
    `mutation($input: CreateProductInput!) { createProduct(input: $input) { variants { id } } }`,
    {
      input: {
        name: 'Bench Product',
        sku: `BENCH-${Date.now()}`,
        category: 'Bench',
        variants: [{ sku: `BENCH-V-${Date.now()}`, name: 'Only', priceCents: 1000, stockOnHand: 1000000, lowStockThreshold: 0 }],
      },
    },
    token,
  );
  const variantId = product.createProduct.variants[0].id;

  await post(`{ products(filter: { take: 20 }) { totalCount } }`, {}, token);

  const cached = [];
  for (let index = 0; index < ITERATIONS; index += 1) {
    cached.push(await time(() => post(`{ products(filter: { take: 20 }) { totalCount } }`, {}, token)));
  }

  const orders = [];
  for (let index = 0; index < ITERATIONS; index += 1) {
    orders.push(
      await time(() =>
        post(
          `mutation($input: CreateOrderInput!) { createOrder(input: $input) { id number } }`,
          { input: { customerName: 'Bench Buyer', customerPhone: '01000000000', items: [{ variantId, quantity: 1 }] } },
          token,
        ),
      ),
    );
  }

  console.log(`Stockroom API benchmark — ${BASE}`);
  console.log(`iterations: ${ITERATIONS} per path, shop ${slug}\n`);
  console.table({
    'catalogue (Redis cached)': stats(cached),
    'create order (Postgres txn)': stats(orders),
  });
  console.log('\nmilliseconds, measured on this machine at ' + new Date().toISOString());
};

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
