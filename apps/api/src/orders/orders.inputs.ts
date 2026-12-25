import { Field, InputType, Int } from '@nestjs/graphql';
import { OrderStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsEnum,
  IsInt,
  IsOptional,
  IsPhoneNumber,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

@InputType()
export class OrderItemInput {
  @Field()
  @IsString()
  variantId: string;

  @Field(() => Int)
  @IsInt()
  @Min(1)
  quantity: number;

  @Field(() => Int, {
    nullable: true,
    description: 'Override the catalogue price, e.g. a staff discount. Defaults to the variant price.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  unitPriceCents?: number;
}

@InputType()
export class CreateOrderInput {
  @Field()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  customerName: string;

  @Field()
  @IsString()
  @MinLength(6)
  @MaxLength(24)
  customerPhone: string;

  @Field({ nullable: true, defaultValue: 'cash' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  paymentMethod?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;

  @Field(() => [OrderItemInput])
  @ValidateNested({ each: true })
  @Type(() => OrderItemInput)
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  items: OrderItemInput[];
}

@InputType()
export class OrderFilterInput {
  @Field(() => OrderStatus, { nullable: true })
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;

  @Field({ nullable: true, description: 'Matches customer name, phone or order number.' })
  @IsOptional()
  @IsString()
  search?: string;

  @Field(() => Int, { nullable: true, defaultValue: 20 })
  @IsOptional()
  @IsInt()
  @Min(1)
  take?: number;

  @Field(() => Int, { nullable: true, defaultValue: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  skip?: number;
}
