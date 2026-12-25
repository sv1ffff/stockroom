import { Global, Module } from '@nestjs/common';
import { RedisService } from './redis.service';
import { RedisPubSub } from './redis-pubsub';

@Global()
@Module({
  providers: [RedisService, RedisPubSub],
  exports: [RedisService, RedisPubSub],
})
export class RedisModule {}
