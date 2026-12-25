import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/** Atomic fixed-window counter: returns {hits, ttlMs}. */
const HIT_SCRIPT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
return {hits, ttl}
`;

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;
  private readonly subscribers = new Set<Redis>();
  readonly url: string;

  constructor(config: ConfigService) {
    this.url = config.get<string>('redisUrl');
    this.client = new Redis(this.url, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
    });
    this.client.on('error', (err) => this.logger.error(`Redis error: ${err.message}`));
    this.client.on('ready', () => this.logger.log('Redis connected'));
  }

  get raw(): Redis {
    return this.client;
  }

  async ping(): Promise<number> {
    const started = Date.now();
    await this.client.ping();
    return Date.now() - started;
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.client.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length) await this.client.del(...keys);
  }

  async incr(key: string): Promise<number> {
    return this.client.incr(key);
  }

  async publish(channel: string, payload: unknown): Promise<void> {
    await this.client.publish(channel, JSON.stringify(payload));
  }

  /** Dedicated connection for a pub/sub subscriber; Redis forbids other commands on it. */
  createSubscriber(): Redis {
    const sub = this.client.duplicate();
    this.subscribers.add(sub);
    return sub;
  }

  async hit(key: string, windowMs: number): Promise<{ hits: number; ttlMs: number }> {
    const [hits, ttlMs] = (await this.client.eval(HIT_SCRIPT, 1, key, windowMs)) as [number, number];
    return { hits, ttlMs };
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.subscribers].map((sub) => sub.quit().catch(() => undefined)));
    await this.client.quit().catch(() => undefined);
  }
}
