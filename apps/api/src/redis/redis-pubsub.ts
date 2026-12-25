import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type Redis from 'ioredis';
import { RedisService } from './redis.service';

interface Subscription {
  channel: string;
  client: Redis;
  listener: (channel: string, message: string) => void;
}

/**
 * Redis pub/sub fan-out for GraphQL subscriptions, so every API instance shares
 * the same event stream: an order created on instance A reaches a dashboard
 * connected to instance B.
 */
@Injectable()
export class RedisPubSub implements OnModuleDestroy {
  private readonly logger = new Logger(RedisPubSub.name);
  private readonly subscriptions = new Map<number, Subscription>();
  private nextId = 1;

  constructor(private readonly redis: RedisService) {}

  async publish(triggerName: string, payload: unknown): Promise<void> {
    await this.redis.publish(this.channel(triggerName), payload);
  }

  async subscribe(triggerName: string, onMessage: (payload: any) => void): Promise<number> {
    const channel = this.channel(triggerName);
    const client = this.redis.createSubscriber();
    const listener = (incoming: string, message: string) => {
      if (incoming !== channel) return;
      try {
        onMessage(JSON.parse(message));
      } catch (err) {
        this.logger.warn(`Dropping malformed event on ${channel}`);
      }
    };
    client.on('message', listener);
    await client.subscribe(channel);

    const id = this.nextId++;
    this.subscriptions.set(id, { channel, client, listener });
    return id;
  }

  /**
   * Bridge between a Redis subscription and the async iterator GraphQL expects.
   * Values that arrive before the resolver calls next() are queued.
   */
  asyncIterableIterator<T>(triggers: string | string[]): AsyncIterableIterator<T> {
    const triggerList = Array.isArray(triggers) ? triggers : [triggers];
    const queue: T[] = [];
    const waiting: ((result: IteratorResult<T>) => void)[] = [];
    let closed = false;
    let subscriptionIds: number[] = [];

    const push = (value: T) => {
      if (closed) return;
      const resolve = waiting.shift();
      if (resolve) resolve({ value, done: false });
      else queue.push(value);
    };

    const close = async () => {
      if (closed) return;
      closed = true;
      await Promise.all(subscriptionIds.map((id) => this.unsubscribe(id)));
      subscriptionIds = [];
      for (const resolve of waiting.splice(0)) resolve({ value: undefined, done: true });
    };

    const iterator: AsyncIterableIterator<T> = {
      next: () => {
        if (queue.length) return Promise.resolve({ value: queue.shift() as T, done: false });
        if (closed) return Promise.resolve({ value: undefined, done: true });
        return new Promise<IteratorResult<T>>((resolve) => waiting.push(resolve));
      },
      return: async () => {
        await close();
        return { value: undefined, done: true };
      },
      throw: async (error?: unknown) => {
        await close();
        throw error;
      },
      [Symbol.asyncIterator]: () => iterator,
    };

    void Promise.all(triggerList.map((trigger) => this.subscribe(trigger, push))).then((ids) => {
      subscriptionIds = ids;
      if (closed) void Promise.all(ids.map((id) => this.unsubscribe(id)));
    });

    return iterator;
  }

  async unsubscribe(subId: number): Promise<void> {
    const sub = this.subscriptions.get(subId);
    if (!sub) return;
    this.subscriptions.delete(subId);
    sub.client.off('message', sub.listener);
    await sub.client.unsubscribe(sub.channel).catch(() => undefined);
    await sub.client.quit().catch(() => undefined);
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.subscriptions.keys()].map((id) => this.unsubscribe(id)));
  }

  private channel(triggerName: string): string {
    return `stockroom:events:${triggerName}`;
  }
}
