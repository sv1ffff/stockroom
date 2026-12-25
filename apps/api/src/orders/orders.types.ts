import { Field, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import { OrderStatus } from '@prisma/client';

registerEnumType(OrderStatus, {
  name: 'OrderStatus',
  description: 'PENDING → CONFIRMED → SHIPPED → DELIVERED; anything before DELIVERED can be CANCELLED.',
});

@ObjectType()
export class OrderItemType {
  @Field()
  id: string;

  @Field()
  variantId: string;

  @Field()
  variantSku: string;

  @Field()
  variantName: string;

  @Field()
  productName: string;

  @Field(() => Int)
  quantity: number;

  @Field(() => Int)
  unitPriceCents: number;

  @Field(() => Int)
  lineTotalCents: number;
}

@ObjectType()
export class OrderType {
  @Field()
  id: string;

  @Field(() => Int, { description: 'Per-shop order number shown to customers.' })
  number: number;

  @Field(() => OrderStatus)
  status: OrderStatus;

  @Field()
  customerName: string;

  @Field()
  customerPhone: string;

  @Field()
  paymentMethod: string;

  @Field({ nullable: true })
  note?: string;

  @Field(() => Int)
  totalCents: number;

  @Field(() => Int)
  itemCount: number;

  @Field()
  createdAt: Date;

  @Field()
  updatedAt: Date;

  @Field(() => [OrderItemType])
  items: OrderItemType[];
}

@ObjectType()
export class StatusCountType {
  @Field(() => OrderStatus)
  status: OrderStatus;

  @Field(() => Int)
  count: number;
}

@ObjectType()
export class OrderConnection {
  @Field(() => [OrderType])
  nodes: OrderType[];

  @Field(() => Int)
  totalCount: number;

  @Field(() => [StatusCountType], { description: 'Counts for every status, for the dashboard tabs.' })
  countsByStatus: StatusCountType[];
}
