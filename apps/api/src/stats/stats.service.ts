import { Injectable } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { DashboardStatsType } from './stats.types';

const STATS_TTL_SECONDS = 30;

@Injectable()
export class StatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async dashboard(tenantId: string, months = 8): Promise<DashboardStatsType> {
    const cacheKey = `stats:dashboard:${tenantId}:${months}`;
    const cached = await this.redis.getJson<DashboardStatsType>(cacheKey);
    if (cached) return cached;

    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const lastMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const windowStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));

    const [
      thisMonth,
      lastMonth,
      ordersTotal,
      products,
      lowStockVariants,
      customers,
      revenueByMonth,
      salesByCategory,
      grouped,
    ] = await Promise.all([
      this.prisma.order.aggregate({
        where: { tenantId, status: { not: OrderStatus.CANCELLED }, createdAt: { gte: monthStart } },
        _sum: { totalCents: true },
        _count: { _all: true },
      }),
      this.prisma.order.aggregate({
        where: {
          tenantId,
          status: { not: OrderStatus.CANCELLED },
          createdAt: { gte: lastMonthStart, lt: monthStart },
        },
        _sum: { totalCents: true },
      }),
      this.prisma.order.count({ where: { tenantId } }),
      this.prisma.product.count({ where: { tenantId, archived: false } }),
      this.prisma.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*)::bigint AS count FROM "Variant"
        WHERE "tenantId" = ${tenantId} AND "stockOnHand" <= "lowStockThreshold"
      `,
      this.prisma.order.findMany({ where: { tenantId }, select: { customerPhone: true }, distinct: ['customerPhone'] }),
      this.prisma.$queryRaw<{ month: string; revenue_cents: number; orders: number }[]>`
        SELECT to_char(date_trunc('month', o."createdAt"), 'YYYY-MM') AS month,
               COALESCE(SUM(o."totalCents"), 0)::int AS revenue_cents,
               COUNT(*)::int AS orders
        FROM "Order" o
        WHERE o."tenantId" = ${tenantId}
          AND o.status <> 'CANCELLED'
          AND o."createdAt" >= ${windowStart}
        GROUP BY 1
        ORDER BY 1
      `,
      this.prisma.$queryRaw<{ category: string; revenue_cents: number; units: number }[]>`
        SELECT p.category AS category,
               SUM(oi.quantity * oi."unitPriceCents")::int AS revenue_cents,
               SUM(oi.quantity)::int AS units
        FROM "OrderItem" oi
        JOIN "Order" o ON o.id = oi."orderId"
        JOIN "Variant" v ON v.id = oi."variantId"
        JOIN "Product" p ON p.id = v."productId"
        WHERE o."tenantId" = ${tenantId} AND o.status <> 'CANCELLED'
        GROUP BY 1
        ORDER BY revenue_cents DESC
        LIMIT 6
      `,
      this.prisma.order.groupBy({ by: ['status'], where: { tenantId }, _count: { _all: true } }),
    ]);

    const revenueCents = thisMonth._sum.totalCents ?? 0;
    const lastMonthRevenue = lastMonth._sum.totalCents ?? 0;
    const totalRevenue = salesByCategory.reduce((sum, row) => sum + Number(row.revenue_cents), 0);
    const counts = new Map(grouped.map((row) => [row.status, row._count._all]));

    const stats: DashboardStatsType = {
      revenueCents,
      revenueChangePct:
        lastMonthRevenue > 0
          ? Number((((revenueCents - lastMonthRevenue) / lastMonthRevenue) * 100).toFixed(1))
          : 0,
      ordersThisMonth: thisMonth._count._all,
      ordersTotal,
      products,
      lowStockVariants: Number(lowStockVariants[0]?.count ?? 0),
      customers: customers.length,
      revenueByMonth: this.fillMonths(months, revenueByMonth),
      salesByCategory: salesByCategory.map((row) => ({
        category: row.category,
        revenueCents: Number(row.revenue_cents),
        units: Number(row.units),
        share: totalRevenue > 0 ? Number((Number(row.revenue_cents) / totalRevenue).toFixed(3)) : 0,
      })),
      ordersByStatus: Object.values(OrderStatus).map((status) => ({
        status,
        count: counts.get(status) ?? 0,
      })),
    };

    await this.redis.setJson(cacheKey, stats, STATS_TTL_SECONDS);
    return stats;
  }

  /** Months without sales must still show up on the chart. */
  private fillMonths(
    months: number,
    rows: { month: string; revenue_cents: number; orders: number }[],
  ): DashboardStatsType['revenueByMonth'] {
    const byMonth = new Map(rows.map((row) => [row.month, row]));
    const now = new Date();
    const result: DashboardStatsType['revenueByMonth'] = [];
    for (let index = months - 1; index >= 0; index -= 1) {
      const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - index, 1));
      const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
      const row = byMonth.get(key);
      result.push({
        month: key,
        revenueCents: row ? Number(row.revenue_cents) : 0,
        orders: row ? Number(row.orders) : 0,
      });
    }
    return result;
  }
}
