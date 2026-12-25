import { Field, Float, Int, ObjectType } from '@nestjs/graphql';
import { StatusCountType } from '../orders/orders.types';

@ObjectType()
export class MonthRevenueType {
  @Field({ description: 'Month in YYYY-MM form.' })
  month: string;

  @Field(() => Int)
  revenueCents: number;

  @Field(() => Int)
  orders: number;
}

@ObjectType()
export class CategorySalesType {
  @Field()
  category: string;

  @Field(() => Int)
  revenueCents: number;

  @Field(() => Int)
  units: number;

  @Field(() => Float, { description: 'Share of total revenue, 0-1.' })
  share: number;
}

@ObjectType()
export class DashboardStatsType {
  @Field(() => Int, { description: 'Revenue this month, cancelled orders excluded.' })
  revenueCents: number;

  @Field(() => Float, { description: 'Percent change against last month, 0 when last month was empty.' })
  revenueChangePct: number;

  @Field(() => Int, { description: 'Orders placed this month.' })
  ordersThisMonth: number;

  @Field(() => Int)
  ordersTotal: number;

  @Field(() => Int)
  products: number;

  @Field(() => Int)
  lowStockVariants: number;

  @Field(() => Int, { description: 'Distinct customers who ordered.' })
  customers: number;

  @Field(() => [MonthRevenueType])
  revenueByMonth: MonthRevenueType[];

  @Field(() => [CategorySalesType])
  salesByCategory: CategorySalesType[];

  @Field(() => [StatusCountType])
  ordersByStatus: StatusCountType[];
}
