import { Args, Mutation, Query, Resolver, Subscription } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { GqlAuthGuard } from '../auth/gql-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { AuthUser } from '../common/context';
import { CurrentUser, RateLimit } from '../common/decorators';
import { channels } from '../events/channels';
import { RedisPubSub } from '../redis/redis-pubsub';
import { CreateOrderInput, OrderFilterInput } from './orders.inputs';
import { OrdersService } from './orders.service';
import { OrderConnection, OrderType } from './orders.types';

@Resolver(() => OrderType)
@UseGuards(GqlAuthGuard, RolesGuard)
export class OrdersResolver {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly pubSub: RedisPubSub,
  ) {}

  @Query(() => OrderConnection, { description: 'Order list with the per-status counts the dashboard tabs need.' })
  orders(@CurrentUser() user: AuthUser, @Args('filter', { nullable: true }) filter?: OrderFilterInput) {
    return this.ordersService.list(user.tenantId, filter ?? {});
  }

  @Query(() => OrderType)
  order(@CurrentUser() user: AuthUser, @Args('id') id: string) {
    return this.ordersService.findOne(user.tenantId, id);
  }

  @RateLimit({ points: 120, windowMs: 60_000, key: 'createOrder' })
  @Mutation(() => OrderType, {
    description:
      'Takes stock and creates the order in one transaction. Pass idempotencyKey to make retries safe.',
  })
  createOrder(
    @CurrentUser() user: AuthUser,
    @Args('input') input: CreateOrderInput,
    @Args('idempotencyKey', { nullable: true }) idempotencyKey?: string,
  ) {
    return this.ordersService.create(user.tenantId, input, idempotencyKey);
  }

  @Mutation(() => OrderType)
  updateOrderStatus(
    @CurrentUser() user: AuthUser,
    @Args('id') id: string,
    @Args('status', { type: () => OrderStatus }) status: OrderStatus,
  ) {
    return this.ordersService.updateStatus(user.tenantId, id, status);
  }

  @Subscription(() => OrderType, {
    description: 'Fires for every new order in the signed-in shop.',
    resolve: (payload: OrderType) => payload,
  })
  orderCreated(@CurrentUser() user: AuthUser) {
    return this.pubSub.asyncIterableIterator<OrderType>(channels.orderCreated(user.tenantId));
  }

  @Subscription(() => OrderType, {
    description: 'Fires when an order changes status (confirmed, shipped, delivered, cancelled).',
    resolve: (payload: OrderType) => payload,
  })
  orderUpdated(@CurrentUser() user: AuthUser) {
    return this.pubSub.asyncIterableIterator<OrderType>(channels.orderUpdated(user.tenantId));
  }
}
