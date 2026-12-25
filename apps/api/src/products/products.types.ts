import { Field, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class VariantType {
  @Field()
  id: string;

  @Field()
  productId: string;

  @Field()
  sku: string;

  @Field()
  name: string;

  @Field(() => Int, { description: 'Price in the smallest currency unit (piastres).' })
  priceCents: number;

  @Field(() => Int)
  stockOnHand: number;

  @Field(() => Int)
  lowStockThreshold: number;

  @Field({ description: 'True when stock is at or below the variant threshold.' })
  lowStock: boolean;
}

@ObjectType()
export class ProductType {
  @Field()
  id: string;

  @Field()
  sku: string;

  @Field()
  name: string;

  @Field()
  category: string;

  @Field({ nullable: true })
  description?: string;

  @Field()
  archived: boolean;

  @Field()
  createdAt: Date;

  @Field()
  updatedAt: Date;

  @Field(() => [VariantType])
  variants: VariantType[];

  @Field(() => Int, { description: 'Sum of stock across variants.' })
  totalStock: number;

  @Field(() => Int, { description: 'Lowest variant price, in piastres.' })
  priceFrom: number;
}

@ObjectType()
export class PageInfo {
  @Field()
  hasNextPage: boolean;

  @Field({ nullable: true })
  endCursor?: string;
}

@ObjectType()
export class ProductConnection {
  @Field(() => [ProductType])
  nodes: ProductType[];

  @Field(() => PageInfo)
  pageInfo: PageInfo;

  @Field(() => Int)
  totalCount: number;
}
