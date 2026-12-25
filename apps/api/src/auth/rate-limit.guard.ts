import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext } from '@nestjs/graphql';
import { GraphQLResolveInfo } from 'graphql';
import { GqlContext } from '../common/context';
import { RATE_LIMIT_KEY, RateLimitOptions } from '../common/decorators';
import { DomainError } from '../common/errors';
import { RedisService } from '../redis/redis.service';

/**
 * Fixed-window limiter in Redis. One counter per identity and resolver, so a
 * burst of order creation cannot starve reads, and the limit is shared by every
 * API instance.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly redis: RedisService,
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType<string>() !== 'graphql') return true;

    const gql = GqlExecutionContext.create(context);
    const info = gql.getInfo<GraphQLResolveInfo>();
    if (info.operation.operation === 'subscription') return true;

    const options = this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const points = options?.points ?? this.config.get<number>('rateLimitPerMinute');
    const windowMs = options?.windowMs ?? 60_000;
    const ctx = gql.getContext<GqlContext>();
    const identity = ctx.user?.userId ?? ctx.req?.ip ?? 'anonymous';
    const bucket = options?.key ?? info.fieldName;

    const { hits, ttlMs } = await this.redis.hit(`ratelimit:${bucket}:${identity}`, windowMs);
    if (hits > points) {
      throw new DomainError('RATE_LIMITED', `Too many requests — retry in ${Math.ceil(ttlMs / 1000)}s`, {
        retryAfterMs: ttlMs,
        limit: points,
      });
    }
    return true;
  }
}
