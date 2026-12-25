import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

@Controller()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get('health')
  async health() {
    const [database, cache] = await Promise.allSettled([this.prisma.ping(), this.redis.ping()]);
    const ok = database.status === 'fulfilled' && cache.status === 'fulfilled';
    return {
      status: ok ? 'ok' : 'degraded',
      uptimeSeconds: Math.round(process.uptime()),
      postgres: database.status === 'fulfilled' ? { ok: true, latencyMs: database.value } : { ok: false },
      redis: cache.status === 'fulfilled' ? { ok: true, latencyMs: cache.value } : { ok: false },
    };
  }

  @Get()
  root() {
    return { service: 'stockroom-api', graphql: '/graphql', health: '/health' };
  }
}
