import { Field, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import { MovementReason } from '@prisma/client';

registerEnumType(MovementReason, {
  name: 'MovementReason',
  description: 'Why a stock balance changed.',
});

@ObjectType()
export class StockMovementType {
  @Field()
  id: string;

  @Field()
  variantId: string;

  @Field()
  variantSku: string;

  @Field()
  productName: string;

  @Field(() => Int, { description: 'Units added (positive) or removed (negative).' })
  delta: number;

  @Field(() => MovementReason)
  reason: MovementReason;

  @Field(() => Int, { description: 'Stock on hand right after this movement.' })
  balanceAfter: number;

  @Field({ nullable: true })
  orderId?: string;

  @Field({ nullable: true })
  note?: string;

  @Field()
  createdAt: Date;
}

@ObjectType()
export class StockLevelType {
  @Field()
  variantId: string;

  @Field()
  productId: string;

  @Field()
  productName: string;

  @Field()
  variantName: string;

  @Field()
  sku: string;

  @Field(() => Int)
  stockOnHand: number;

  @Field(() => Int)
  lowStockThreshold: number;

  @Field()
  lowStock: boolean;
}
