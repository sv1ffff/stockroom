import { Role } from '@prisma/client';

export interface AuthUser {
  userId: string;
  tenantId: string;
  role: Role;
  email: string;
  name: string;
}

export interface GqlContext {
  req?: { headers?: Record<string, string>; ip?: string };
  user: AuthUser | null;
  ip?: string;
}
