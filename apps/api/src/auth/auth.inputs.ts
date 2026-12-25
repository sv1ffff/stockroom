import { Field, InputType } from '@nestjs/graphql';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

@InputType()
export class RegisterInput {
  @Field({ description: 'Shop name shown in the dashboard.' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  shopName: string;

  @Field({ description: 'URL-safe shop handle, unique across the platform.' })
  @IsString()
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, { message: 'shopSlug must be lowercase letters, numbers and dashes' })
  @MinLength(3)
  @MaxLength(40)
  shopSlug: string;

  @Field()
  @IsString()
  @MinLength(2)
  ownerName: string;

  @Field()
  @IsEmail()
  email: string;

  @Field()
  @IsString()
  @MinLength(8, { message: 'password must be at least 8 characters' })
  @MaxLength(72)
  password: string;
}

@InputType()
export class LoginInput {
  @Field()
  @IsEmail()
  email: string;

  @Field()
  @IsString()
  password: string;

  @Field({ nullable: true, description: 'Needed only when the same email exists in more than one shop.' })
  @IsOptional()
  @IsString()
  shopSlug?: string;
}

@InputType()
export class RefreshInput {
  @Field()
  @IsString()
  refreshToken: string;
}
