import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/prisma/prisma.service';
import { RedisService } from '../../src/redis/redis.service';

export interface TestContext {
  app: INestApplication;
  prisma: PrismaService;
  redis: RedisService;
  gql: <T = any>(query: string, variables?: Record<string, unknown>, token?: string) => Promise<T>;
  close: () => Promise<void>;
}

export async function createTestApp(): Promise<TestContext> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  await app.listen(0);
  const prisma = app.get(PrismaService);
  const redis = app.get(RedisService);
  // Rate limits are shared state in Redis; each suite starts from a clean window.
  const limitKeys = await redis.raw.keys('ratelimit:*');
  if (limitKeys.length) await redis.raw.del(...limitKeys);

  const server = app.getHttpServer();

  const gql = async <T = any>(query: string, variables: Record<string, unknown> = {}, token?: string) => {
    const response = await request(server)
      .post('/graphql')
      .set('content-type', 'application/json')
      .set(token ? { authorization: `Bearer ${token}` } : {})
      .send({ query, variables });
    if (response.body.errors?.length) {
      const error: any = new Error(response.body.errors[0].message);
      error.code = response.body.errors[0].extensions?.code;
      error.extensions = response.body.errors[0].extensions;
      throw error;
    }
    return response.body.data as T;
  };

  return {
    app,
    prisma,
    redis,
    gql,
    close: async () => {
      await app.close();
    },
  };
}

/** Deletes a shop and everything under it, in foreign-key order. */
export async function cleanupShop(prisma: PrismaService, slug: string | string[]): Promise<void> {
  const slugs = Array.isArray(slug) ? slug : [slug];
  const tenants = await prisma.tenant.findMany({ where: { slug: { in: slugs } }, select: { id: true } });
  for (const tenant of tenants) {
    await prisma.order.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.product.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.tenant.delete({ where: { id: tenant.id } });
  }
}

export const registerShop = async (ctx: TestContext, slug: string, email?: string) => {
  const data = await ctx.gql<{ register: any }>(
    `mutation Register($input: RegisterInput!) {
      register(input: $input) {
        accessToken
        refreshToken
        user { id role tenant { id slug } }
      }
    }`,
    {
      input: {
        shopName: `Shop ${slug}`,
        shopSlug: slug,
        ownerName: 'Owner',
        email: email ?? `owner@${slug}.test`,
        password: 'sup3r-secret',
      },
    },
  );
  return data.register;
};
