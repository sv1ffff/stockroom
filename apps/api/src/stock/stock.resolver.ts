import { Args, Int, Mutation, Query, Resolver, Subscription } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { GqlAuthGuard } from '../auth/gql-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { AuthUser } from '../common/context';
import { CurrentUser, Roles } from '../common/decorators';
import { channels } from '../events/channels';
import { AdjustStockInput } from '../products/products.inputs';
import { RedisPubSub } from '../redis/redis-pubsub';
import { StockService } from './stock.service';
import { StockLevelType, StockMovementType } from './stock.types';

@Resolver()
@UseGuards(GqlAuthGuard, RolesGuard)
export class StockResolver {
  constructor(
    private readonly stock: StockService,
    private readonly pubSub: RedisPubSub,
  ) {}

  @Query(() => [StockLevelType], { description: 'Stock per variant, lowest balance first.' })
  stockLevels(
    @CurrentUser() user: AuthUser,
    @Args('lowStockOnly', { nullable: true, defaultValue: false }) lowStockOnly?: boolean,
  ) {
    return this.stock.levels(user.tenantId, lowStockOnly);
  }

  @Query(() => [StockMovementType])
  stockMovements(
    @CurrentUser() user: AuthUser,
    @Args('variantId', { nullable: true }) variantId?: string,
    @Args('take', { type: () => Int, nullable: true, defaultValue: 50 }) take?: number,
  ) {
    return this.stock.movements(user.tenantId, variantId, take);
  }

  @Roles(Role.OWNER, Role.STAFF)
  @Mutation(() => StockMovementType, { description: 'Restock, count correction or write-off.' })
  adjustStock(@CurrentUser() user: AuthUser, @Args('input') input: AdjustStockInput) {
    return this.stock.adjust(user.tenantId, input);
  }

  @Subscription(() => StockLevelType, {
    description: 'Fires when a variant balance changes, so the stock board stays live.',
    resolve: (payload: StockLevelType) => payload,
  })
  stockChanged(@CurrentUser() user: AuthUser) {
    return this.pubSub.asyncIterableIterator<StockLevelType>(channels.stockChanged(user.tenantId));
  }
}
