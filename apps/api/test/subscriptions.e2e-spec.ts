import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createClient, Client } from 'graphql-ws';
import request from 'supertest';
import WebSocket from 'ws';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { RedisService } from '../src/redis/redis.service';
import { cleanupShop } from './utils/harness';

/**
 * Proves the Redis pub/sub bridge: the mutation goes in over HTTP, the event
 * comes back over the websocket connection.
 */
describe('GraphQL subscriptions', () => {
  let app: INestApplication;
  let port: number;
  let token: string;
  let variantId: string;
  let client: Client;

  const gql = async (query: string, variables: Record<string, unknown> = {}, auth?: string) => {
    const response = await request(app.getHttpServer())
      .post('/graphql')
      .set('content-type', 'application/json')
      .set(auth ? { authorization: `Bearer ${auth}` } : {})
      .send({ query, variables });
    if (response.body.errors?.length) throw new Error(response.body.errors[0].message);
    return response.body.data;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    await app.listen(0);
    port = (app.getHttpServer().address() as any).port;

    await cleanupShop(app.get(PrismaService), 'live-shop');

    const redis = app.get(RedisService);
    const limitKeys = await redis.raw.keys('ratelimit:*');
    if (limitKeys.length) await redis.raw.del(...limitKeys);

    const register = await gql(
      `mutation { register(input: { shopName: "Live Shop", shopSlug: "live-shop", ownerName: "Owner",
        email: "owner@live-shop.test", password: "sup3r-secret" }) { accessToken } }`,
    );
    token = register.register.accessToken;

    const product = await gql(
      `mutation { createProduct(input: { name: "Live Lamp", sku: "LL-1", category: "Lighting",
        variants: [{ sku: "LL-1-A", name: "One", priceCents: 2000, stockOnHand: 5, lowStockThreshold: 1 }] }) { variants { id } } }`,
      {},
      token,
    );
    variantId = product.createProduct.variants[0].id;

    client = createClient({
      url: `ws://127.0.0.1:${port}/graphql`,
      webSocketImpl: WebSocket as any,
      connectionParams: { authorization: `Bearer ${token}` },
      retryAttempts: 0,
    });
  });

  afterAll(async () => {
    await client?.dispose();
    await cleanupShop(app.get(PrismaService), 'live-shop');
    await app.close();
  });

  it('delivers a new order to a subscribed dashboard', async () => {
    const received = new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('No event within 10s')), 10_000);
      const unsubscribe = client.subscribe(
        { query: `subscription { orderCreated { id number customerName totalCents status } }` },
        {
          next: (value: any) => {
            clearTimeout(timer);
            unsubscribe();
            resolve((value as any).data?.orderCreated ?? (value as any).orderCreated ?? value);
          },
          error: (error: unknown) => {
            clearTimeout(timer);
            reject(error);
          },
          complete: () => undefined,
        },
      );
    });

    await new Promise((resolve) => setTimeout(resolve, 500));

    await gql(
      `mutation($variantId: String!) { createOrder(input: { customerName: "Live Buyer", customerPhone: "01011112222",
        items: [{ variantId: $variantId, quantity: 1 }] }) { id } }`,
      { variantId },
      token,
    );

    const event = await received;
    expect(event.customerName).toBe('Live Buyer');
    expect(event.status).toBe('PENDING');
    expect(event.totalCents).toBe(2000);
  });
});
