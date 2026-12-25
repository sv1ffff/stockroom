import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { AuthUser } from '../common/context';
import { CurrentUser, Public, RateLimit } from '../common/decorators';
import { LoginInput, RefreshInput, RegisterInput } from './auth.inputs';
import { AuthService } from './auth.service';
import { AuthPayload, UserType } from './auth.types';
import { GqlAuthGuard } from './gql-auth.guard';

@Resolver()
@UseGuards(GqlAuthGuard)
export class AuthResolver {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @RateLimit({ points: 5, windowMs: 60_000, key: 'register' })
  @Mutation(() => AuthPayload, { description: 'Create a shop and its owner account.' })
  register(@Args('input') input: RegisterInput): Promise<AuthPayload> {
    return this.auth.register(input);
  }

  @Public()
  @RateLimit({ points: 10, windowMs: 60_000, key: 'login' })
  @Mutation(() => AuthPayload)
  login(@Args('input') input: LoginInput): Promise<AuthPayload> {
    return this.auth.login(input);
  }

  @Public()
  @Mutation(() => AuthPayload, { description: 'Exchange a refresh token for a new pair (rotation).' })
  refresh(@Args('input') input: RefreshInput): Promise<AuthPayload> {
    return this.auth.refresh(input.refreshToken);
  }

  @Public()
  @Mutation(() => Boolean)
  logout(@Args('input') input: RefreshInput): Promise<boolean> {
    return this.auth.logout(input.refreshToken);
  }

  @Query(() => UserType)
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.userId);
  }
}
