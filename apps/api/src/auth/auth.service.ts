import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Role, Tenant, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { DomainError } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';
import { LoginInput, RegisterInput } from './auth.inputs';
import { AuthPayload } from './auth.types';

type UserWithTenant = User & { tenant: Tenant };

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(input: RegisterInput): Promise<AuthPayload> {
    const slug = input.shopSlug.toLowerCase();
    const taken = await this.prisma.tenant.findUnique({ where: { slug } });
    if (taken) {
      throw new DomainError('CONFLICT', 'That shop handle is already taken');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const tenant = await this.prisma.tenant.create({
      data: {
        name: input.shopName,
        slug,
        users: {
          create: {
            email: input.email.toLowerCase(),
            name: input.ownerName,
            passwordHash,
            role: Role.OWNER,
          },
        },
      },
      include: { users: true },
    });

    return this.issueTokens({ ...tenant.users[0], tenant });
  }

  async login(input: LoginInput): Promise<AuthPayload> {
    const email = input.email.toLowerCase();
    const users = await this.prisma.user.findMany({
      where: {
        email,
        ...(input.shopSlug ? { tenant: { slug: input.shopSlug.toLowerCase() } } : {}),
      },
      include: { tenant: true },
    });

    if (users.length === 0) {
      throw new DomainError('UNAUTHENTICATED', 'Wrong email or password');
    }
    if (users.length > 1) {
      throw new DomainError('VALIDATION', 'This email belongs to more than one shop — pass shopSlug');
    }

    const user = users[0];
    const passwordOk = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordOk) {
      throw new DomainError('UNAUTHENTICATED', 'Wrong email or password');
    }

    return this.issueTokens(user);
  }

  /**
   * Refresh tokens are single-use: the presented token is revoked and a new
   * pair is issued, so a stolen token stops working as soon as the real client
   * refreshes.
   */
  async refresh(rawToken: string): Promise<AuthPayload> {
    const tokenHash = sha256(rawToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { include: { tenant: true } } },
    });

    if (!stored || stored.revokedAt || stored.expiresAt.getTime() < Date.now()) {
      throw new DomainError('UNAUTHENTICATED', 'Refresh token is invalid or expired');
    }

    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    return this.issueTokens(stored.user);
  }

  async logout(rawToken: string): Promise<boolean> {
    const tokenHash = sha256(rawToken);
    const result = await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return result.count > 0;
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { tenant: true } });
    if (!user) throw new DomainError('NOT_FOUND', 'User no longer exists');
    return user;
  }

  private async issueTokens(user: UserWithTenant): Promise<AuthPayload> {
    const accessTtl = this.config.get<number>('jwt.accessTtl');
    const accessToken = await this.jwt.signAsync(
      {
        sub: user.id,
        tenantId: user.tenantId,
        role: user.role,
        email: user.email,
        name: user.name,
      },
      { secret: this.config.get<string>('jwt.accessSecret'), expiresIn: accessTtl },
    );

    const refreshToken = randomBytes(48).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(Date.now() + this.config.get<number>('jwt.refreshTtl') * 1000),
      },
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: accessTtl,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        tenant: {
          id: user.tenant.id,
          name: user.tenant.name,
          slug: user.tenant.slug,
          currency: user.tenant.currency,
        },
      },
    };
  }
}
