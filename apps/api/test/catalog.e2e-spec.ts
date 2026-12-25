import { TestContext, cleanupShop, createTestApp, registerShop } from './utils/harness';

describe('Catalogue', () => {
  let ctx: TestContext;
  let token: string;
  let tenantId: string;

  const addProduct = (name: string, sku: string, stock = 10) =>
    ctx.gql<{ createProduct: any }>(
      `mutation Create($input: CreateProductInput!) {
        createProduct(input: $input) {
          id name totalStock priceFrom
          variants { id sku stockOnHand lowStock }
        }
      }`,
      {
        input: {
          name,
          sku,
          category: 'Lighting',
          variants: [
            { sku: `${sku}-A`, name: 'Small', priceCents: 10000, stockOnHand: stock, lowStockThreshold: 5 },
            { sku: `${sku}-B`, name: 'Large', priceCents: 15000, stockOnHand: 2, lowStockThreshold: 5 },
          ],
        },
      },
      token,
    );

  beforeAll(async () => {
    ctx = await createTestApp();
    const auth = await registerShop(ctx, 'catalog-shop');
    token = auth.accessToken;
    tenantId = auth.user.tenant.id;
  });

  afterAll(async () => {
    await ctx.prisma.tenant.deleteMany({ where: { slug: 'catalog-shop' } });
    await ctx.close();
  });

  it('creates a product with variants and an opening stock movement', async () => {
    const { createProduct } = await addProduct('Desk Lamp', 'DL-1', 12);
    expect(createProduct.totalStock).toBe(14);
    expect(createProduct.priceFrom).toBe(10000);

    const movements = await ctx.prisma.stockMovement.count({ where: { variantId: createProduct.variants[0].id } });
    expect(movements).toBe(1);
  });

  it('serves the second page read from the Redis cache', async () => {
    const query = `{ products(filter: { take: 5 }) { totalCount nodes { id } } }`;
    await ctx.gql(query, {}, token);
    const cached = await ctx.redis.raw.keys(`catalog:${tenantId}:*`);
    expect(cached.length).toBeGreaterThan(0);

    const second = await ctx.gql<{ products: any }>(query, {}, token);
    expect(second.products.totalCount).toBe(1);
  });

  it('drops the cached pages when the catalogue changes', async () => {
    await ctx.gql(`{ products(filter: { take: 5 }) { totalCount } }`, {}, token);
    await addProduct('Floor Lamp', 'FL-1', 3);

    const after = await ctx.gql<{ products: any }>(
      `{ products(filter: { take: 5 }) { totalCount nodes { name } } }`,
      {},
      token,
    );
    expect(after.products.totalCount).toBe(2);
    expect(after.products.nodes.map((node: any) => node.name)).toContain('Floor Lamp');
  });

  it('filters by search and by low stock', async () => {
    const search = await ctx.gql<{ products: any }>(
      `{ products(filter: { search: "Floor" }) { nodes { name } } }`,
      {},
      token,
    );
    expect(search.products.nodes).toHaveLength(1);

    // Both products have a variant at or below its threshold (Desk Lamp's Large, Floor Lamp's only variant).
    const lowStock = await ctx.gql<{ products: any }>(
      `{ products(filter: { lowStockOnly: true }) { nodes { name } } }`,
      {},
      token,
    );
    expect(lowStock.products.nodes.map((node: any) => node.name).sort()).toEqual(['Desk Lamp', 'Floor Lamp']);
  });
});
