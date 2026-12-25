import { Field, InputType, Int } from '@nestjs/graphql';
import { MovementReason } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

@InputType()
export class ProductFilterInput {
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  search?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  category?: string;

  @Field({ nullable: true, description: 'Only products with at least one variant at or below its threshold.' })
  @IsOptional()
  @IsBoolean()
  lowStockOnly?: boolean;

  @Field({ nullable: true, description: 'Include archived products.' })
  @IsOptional()
  @IsBoolean()
  includeArchived?: boolean;

  @Field(() => Int, { nullable: true, defaultValue: 20 })
  @IsOptional()
  @IsInt()
  @Min(1)
  take?: number;

  @Field({ nullable: true, description: 'Product id from pageInfo.endCursor.' })
  @IsOptional()
  @IsString()
  cursor?: string;
}

@InputType()
export class VariantInput {
  @Field()
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  sku: string;

  @Field({ description: 'Variant label, e.g. "500 ml" or "Black / L".' })
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name: string;

  @Field(() => Int)
  @IsInt()
  @Min(0)
  priceCents: number;

  @Field(() => Int, { nullable: true, defaultValue: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  stockOnHand?: number;

  @Field(() => Int, { nullable: true, defaultValue: 5 })
  @IsOptional()
  @IsInt()
  @Min(0)
  lowStockThreshold?: number;
}

@InputType()
export class CreateProductInput {
  @Field()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @Field()
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  sku: string;

  @Field()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  category: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @Field(() => [VariantInput])
  @ValidateNested({ each: true })
  @Type(() => VariantInput)
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  variants: VariantInput[];
}

@InputType()
export class UpdateProductInput {
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  category?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

@InputType()
export class AdjustStockInput {
  @Field()
  @IsString()
  variantId: string;

  @Field(() => Int, { description: 'Positive to add stock, negative to remove it.' })
  @IsInt()
  delta: number;

  @Field(() => MovementReason, { description: 'RESTOCK for deliveries, ADJUSTMENT for counts and write-offs.' })
  @IsEnum(MovementReason)
  reason: MovementReason;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}
