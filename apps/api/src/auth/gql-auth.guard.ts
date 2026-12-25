import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext } from '@nestjs/graphql';
import { GqlContext } from '../common/context';
import { PUBLIC_KEY } from '../common/decorators';
import { DomainError } from '../common/errors';

/** Authentication is resolved once per request in the GraphQL context factory. */
@Injectable()
export class GqlAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // Only GraphQL resolvers are authenticated here; REST routes (health) are open.
    if (context.getType<string>() !== 'graphql') return true;

    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const ctx = GqlExecutionContext.create(context).getContext<GqlContext>();
    if (!ctx.user) {
      throw new DomainError('UNAUTHENTICATED', 'Sign in to continue');
    }
    return true;
  }
}
