import { Args, Int, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/gql-auth.guard';
import { AuthUser } from '../common/context';
import { CurrentUser } from '../common/decorators';
import { StatsService } from './stats.service';
import { DashboardStatsType } from './stats.types';

@Resolver()
@UseGuards(GqlAuthGuard)
export class StatsResolver {
  constructor(private readonly stats: StatsService) {}

  @Query(() => DashboardStatsType, { description: 'Everything the dashboard header and charts need. Cached 30s.' })
  dashboardStats(
    @CurrentUser() user: AuthUser,
    @Args('months', { type: () => Int, nullable: true, defaultValue: 8 }) months?: number,
  ) {
    return this.stats.dashboard(user.tenantId, months ?? 8);
  }
}
