import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext } from '@nestjs/graphql';
import { Role } from '@prisma/client';
import { GqlContext } from '../common/context';
import { ROLES_KEY } from '../common/decorators';
import { DomainError } from '../common/errors';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const ctx = GqlExecutionContext.create(context).getContext<GqlContext>();
    const role = ctx.user?.role;
    if (!role || !required.includes(role)) {
      throw new DomainError('FORBIDDEN', `This action needs the ${required.join(' or ')} role`);
    }
    return true;
  }
}
