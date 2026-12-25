import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { RedisService } from '../redis/redis.service';

/**
 * Catalogue reads are the hottest path in the dashboard, so product lists are
 * cached in Redis. The key carries a per-tenant version counter: a write bumps
 * the counter instead of walking the cache, which makes invalidation O(1) and
 * keeps stale pages from being served.
 */
@Injectable()
export class CatalogCacheService {
  private static readonly TTL_SECONDS = 60;

  constructor(private readonly redis: RedisService) {}

  async get<T>(tenantId: string, filter: unknown): Promise<T | null> {
    return this.redis.getJson<T>(await this.key(tenantId, filter));
  }

  async set(tenantId: string, filter: unknown, value: unknown): Promise<void> {
    await this.redis.setJson(await this.key(tenantId, filter), value, CatalogCacheService.TTL_SECONDS);
  }

  async invalidate(tenantId: string): Promise<void> {
    await this.redis.incr(`catalog:version:${tenantId}`);
  }

  private async key(tenantId: string, filter: unknown): Promise<string> {
    const version = (await this.redis.get(`catalog:version:${tenantId}`)) ?? '0';
    const hash = createHash('sha1').update(JSON.stringify(filter ?? {})).digest('hex').slice(0, 16);
    return `catalog:${tenantId}:v${version}:${hash}`;
  }
}
