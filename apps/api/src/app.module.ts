import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { JwtService } from '@nestjs/jwt';
import { AuthModule } from './auth/auth.module';
import { GqlAuthGuard } from './auth/gql-auth.guard';
import { RateLimitGuard } from './auth/rate-limit.guard';
import { RolesGuard } from './auth/roles.guard';
import { AuthUser } from './common/context';
import { config } from './config/configuration';
import { HealthController } from './health/health.controller';
import { OrdersModule } from './orders/orders.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProductsModule } from './products/products.module';
import { RedisModule } from './redis/redis.module';
import { StatsModule } from './stats/stats.module';
import { StockModule } from './stock/stock.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [config], cache: true }),
    PrismaModule,
    RedisModule,
    AuthModule,
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      imports: [ConfigModule, AuthModule],
      inject: [ConfigService, JwtService],
      useFactory: (configService: ConfigService, jwt: JwtService) => ({
        // In memory: the schema is generated once at boot. Writing it to disk
        // breaks on read-only filesystems such as a serverless host.
        autoSchemaFile: true,
        sortSchema: true,
        path: '/graphql',
        playground: false,
        introspection: true,
        subscriptions: { 'graphql-ws': true },
        csrfPrevention: false,
        context: async (ctx: any) => {
          const req = ctx?.req;
          // HTTP requests carry the token in a header; websocket connections
          // carry it in the graphql-ws connectionParams.
          const params = ctx?.connectionParams ?? ctx?.extra?.connectionParams ?? {};
          const header: string | undefined = req?.headers?.authorization;
          const fromConnection = params.authorization ?? params.Authorization;
          const raw = header ?? (typeof fromConnection === 'string' ? fromConnection : undefined);

          let user: AuthUser | null = null;
          if (raw) {
            const token = raw.startsWith('Bearer ') ? raw.slice(7) : raw;
            try {
              const payload = await jwt.verifyAsync(token, {
                secret: configService.get<string>('jwt.accessSecret'),
              });
              user = {
                userId: payload.sub,
                tenantId: payload.tenantId,
                role: payload.role,
                email: payload.email,
                name: payload.name,
              };
            } catch {
              user = null;
            }
          }
          return { req, user, ip: req?.ip };
        },
      }),
    }),
    ProductsModule,
    OrdersModule,
    StockModule,
    StatsModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_PIPE, useValue: new ValidationPipe({ whitelist: true, transform: true }) },
    { provide: APP_GUARD, useClass: GqlAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
  ],
})
export class AppModule {}
