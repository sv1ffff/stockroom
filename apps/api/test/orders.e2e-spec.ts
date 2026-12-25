import { TestContext, cleanupShop, createTestApp, registerShop } from './utils/harness';

const CREATE_ORDER = `mutation Create($input: CreateOrderInput!, $key: String) {
  createOrder(input: $input, idempotencyKey: $key) {
    id number status totalCents itemCount
    items { variantSku quantity unitPriceCents lineTotalCents }
  }
}`;

describe('Orders', () => {
  let ctx: TestContext;
  let token: string;
  let otherToken: string;
  let variantId: string;
  let variantSku: string;

  const newOrder = (quantity: number, key?: string) =>
    ctx.gql<any>(
      CREATE_ORDER,
      {
        key,
        input: {
          customerName: 'Nour Customer',
          customerPhone: '01012345678',
          items: [{ variantId, quantity }],
        },
      },
      token,
    );

  beforeAll(async () => {
    ctx = await createTestApp();
    const auth = await registerShop(ctx, 'orders-shop');
    token = auth.accessToken;
    const other = await registerShop(ctx, 'orders-shop-b');
    otherToken = other.accessToken;

    const product = await ctx.gql<any>(
      `mutation { createProduct(input: { name: "Pendant", sku: "P-1", category: "Pendants",
        variants: [{ sku: "P-1-A", name: "Small", priceCents: 5000, stockOnHand: 10, lowStockThreshold: 3 }] }) { variants { id sku } } }`,
      {},
      token,
    );
    variantId = product.createProduct.variants[0].id;
    variantSku = product.createProduct.variants[0].sku;
  });

  afterAll(async () => {
    await cleanupShop(ctx.prisma, ['orders-shop', 'orders-shop-b']);
    await ctx.close();
  });

  it('takes stock and writes a SALE movement', async () => {
    const { createOrder } = await newOrder(3);
    expect(createOrder.totalCents).toBe(15000);
    expect(createOrder.items[0].variantSku).toBe(variantSku);

    const variant = await ctx.prisma.variant.findUniqueOrThrow({ where: { id: variantId } });
    expect(variant.stockOnHand).toBe(7);

    const movement = await ctx.prisma.stockMovement.findFirstOrThrow({
      where: { variantId, reason: 'SALE' },
      orderBy: { createdAt: 'desc' },
    });
    expect(movement.delta).toBe(-3);
    expect(movement.balanceAfter).toBe(7);
  });

  it('refuses to sell more than is on the shelf', async () => {
    await expect(newOrder(999)).rejects.toMatchObject({ code: 'OUT_OF_STOCK' });
  });

  it('returns the same order for a repeated idempotency key', async () => {
    const first = await newOrder(1, 'key-abc');
    const second = await newOrder(1, 'key-abc');
    expect(second.createOrder.id).toBe(first.createOrder.id);
    expect(second.createOrder.number).toBe(first.createOrder.number);
  });

  it('refuses a key reused with a different payload', async () => {
    await newOrder(1, 'key-conflict');
    await expect(newOrder(2, 'key-conflict')).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });

  it('restocks when an order is cancelled', async () => {
    const before = (await ctx.prisma.variant.findUniqueOrThrow({ where: { id: variantId } })).stockOnHand;
    const { createOrder } = await newOrder(2);

    const cancelled = await ctx.gql<any>(
      `mutation Cancel($id: String!) { updateOrderStatus(id: $id, status: CANCELLED) { status } }`,
      { id: createOrder.id },
      token,
    );
    expect(cancelled.updateOrderStatus.status).toBe('CANCELLED');

    const after = (await ctx.prisma.variant.findUniqueOrThrow({ where: { id: variantId } })).stockOnHand;
    expect(after).toBe(before);
  });

  it('rejects an illegal status jump', async () => {
    const { createOrder } = await newOrder(1);
    await expect(
      ctx.gql(`mutation { updateOrderStatus(id: "${createOrder.id}", status: DELIVERED) { status } }`, {}, token),
    ).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
  });

  it('keeps shops apart', async () => {
    const { createOrder } = await newOrder(1);
    await expect(ctx.gql(`query { order(id: "${createOrder.id}") { id } }`, {}, otherToken)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });

    const otherList = await ctx.gql<any>(`{ orders { totalCount } }`, {}, otherToken);
    expect(otherList.orders.totalCount).toBe(0);
  });

  it('lets exactly one of two simultaneous orders take the last unit', async () => {
    const product = await ctx.gql<any>(
      `mutation { createProduct(input: { name: "Last One", sku: "LO-1", category: "Pendants",
        variants: [{ sku: "LO-1-A", name: "Only", priceCents: 1000, stockOnHand: 1, lowStockThreshold: 0 }] }) { variants { id } } }`,
      {},
      token,
    );
    const lastVariantId = product.createProduct.variants[0].id;

    const attempt = () =>
      ctx.gql(
        CREATE_ORDER,
        {
          input: {
            customerName: 'Race Customer',
            customerPhone: '01099999999',
            items: [{ variantId: lastVariantId, quantity: 1 }],
          },
        },
        token,
      );

    const results = await Promise.allSettled([attempt(), attempt()]);
    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected') as PromiseRejectedResult[];

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0].reason as any).code).toBe('OUT_OF_STOCK');

    const variant = await ctx.prisma.variant.findUniqueOrThrow({ where: { id: lastVariantId } });
    expect(variant.stockOnHand).toBe(0);
  });
});
