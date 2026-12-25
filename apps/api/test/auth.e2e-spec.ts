import { TestContext, cleanupShop, createTestApp, registerShop } from './utils/harness';

describe('Authentication and roles', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.prisma.tenant.deleteMany({ where: { slug: { startsWith: 'auth-' } } });
    await ctx.close();
  });

  it('registers a shop with an owner account', async () => {
    const auth = await registerShop(ctx, 'auth-shop');
    expect(auth.user.role).toBe('OWNER');
    expect(auth.accessToken).toBeTruthy();
    expect(auth.refreshToken).toBeTruthy();
  });

  it('rejects a wrong password', async () => {
    await registerShop(ctx, 'auth-shop-b');
    await expect(
      ctx.gql(
        `mutation { login(input: { email: "owner@auth-shop-b.test", password: "nope-nope" }) { accessToken } }`,
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('rotates refresh tokens and refuses the old one', async () => {
    const auth = await registerShop(ctx, 'auth-shop-c');
    const first = await ctx.gql<{ refresh: any }>(
      `mutation Refresh($input: RefreshInput!) { refresh(input: $input) { accessToken refreshToken } }`,
      { input: { refreshToken: auth.refreshToken } },
    );
    expect(first.refresh.refreshToken).not.toBe(auth.refreshToken);

    await expect(
      ctx.gql(`mutation Refresh($input: RefreshInput!) { refresh(input: $input) { accessToken } }`, {
        input: { refreshToken: auth.refreshToken },
      }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('stops a signed-out refresh token', async () => {
    const auth = await registerShop(ctx, 'auth-shop-d');
    await ctx.gql(`mutation Logout($input: RefreshInput!) { logout(input: $input) }`, {
      input: { refreshToken: auth.refreshToken },
    });
    await expect(
      ctx.gql(`mutation Refresh($input: RefreshInput!) { refresh(input: $input) { accessToken } }`, {
        input: { refreshToken: auth.refreshToken },
      }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('requires a token for protected queries', async () => {
    await expect(ctx.gql(`{ me { email } }`)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('gives staff read access but not catalogue writes', async () => {
    const owner = await registerShop(ctx, 'auth-shop-e');
    const passwordHash = (await ctx.prisma.user.findFirstOrThrow({ where: { email: 'owner@auth-shop-e.test' } }))
      .passwordHash;
    await ctx.prisma.user.create({
      data: {
        tenantId: owner.user.tenant.id,
        email: 'staff@auth-shop-e.test',
        name: 'Staff',
        passwordHash,
        role: 'STAFF',
      },
    });

    const staff = await ctx.gql<{ login: any }>(
      `mutation { login(input: { email: "staff@auth-shop-e.test", password: "sup3r-secret" }) { accessToken user { role } } }`,
    );
    expect(staff.login.user.role).toBe('STAFF');

    await expect(
      ctx.gql(
        `mutation { createProduct(input: { name: "Thing", sku: "TH-1", category: "Misc", variants: [{ sku: "TH-1-A", name: "A", priceCents: 100 }] }) { id } }`,
        {},
        staff.login.accessToken,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const read = await ctx.gql<{ products: any }>(`{ products { totalCount } }`, {}, staff.login.accessToken);
    expect(read.products.totalCount).toBe(0);
  });
});
