import { Field, ObjectType, registerEnumType } from '@nestjs/graphql';
import { Role } from '@prisma/client';

registerEnumType(Role, { name: 'Role', description: 'Owner can change the catalogue; staff can work orders.' });

@ObjectType()
export class TenantType {
  @Field()
  id: string;

  @Field()
  name: string;

  @Field()
  slug: string;

  @Field()
  currency: string;
}

@ObjectType()
export class UserType {
  @Field()
  id: string;

  @Field()
  name: string;

  @Field()
  email: string;

  @Field(() => Role)
  role: Role;

  @Field(() => TenantType)
  tenant: TenantType;
}

@ObjectType()
export class AuthPayload {
  @Field()
  accessToken: string;

  @Field()
  refreshToken: string;

  @Field({ description: 'Access token lifetime in seconds.' })
  expiresIn: number;

  @Field(() => UserType)
  user: UserType;
}
