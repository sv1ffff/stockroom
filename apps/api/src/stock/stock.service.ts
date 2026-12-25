import { Injectable, Logger } from '@nestjs/common';
import { MovementReason, Prisma } from '@prisma/client';
import { DomainError } from '../common/errors';
import { channels } from '../events/channels';
import { PrismaService } from '../prisma/prisma.service';
import { CatalogCacheService } from '../products/catalog-cache.service';
import { RedisPubSub } from '../redis/redis-pubsub';
import { AdjustStockInput } from '../products/products.inputs';
import { StockLevelType, StockMovementType } from './stock.types';

@Injectable()
export class StockService {
  private readonly logger = new Logger(StockService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CatalogCacheService,
    private readonly pubSub: RedisPubSub,
  ) {}

  async adjust(tenantId: string, input: AdjustStockInput): Promise<StockMovementType> {
    if (input.delta === 0) {
      throw new DomainError('VALIDATION', 'delta must not be zero');
    }

    const movement = await this.prisma.$transaction(async (tx) => {
      const [variant] = await tx.$queryRaw<{ id: string; stockOnHand: number; sku: string }[]>`
        SELECT id, "stockOnHand", sku FROM "Variant"
        WHERE id = ${input.variantId} AND "tenantId" = ${tenantId}
        FOR UPDATE
      `;
      if (!variant) throw new DomainError('NOT_FOUND', 'Variant not found in this shop');

      const balanceAfter = variant.stockOnHand + input.delta;
      if (balanceAfter < 0) {
        throw new DomainError('VALIDATION', 'This adjustment would push stock below zero', {
          stockOnHand: variant.stockOnHand,
          delta: input.delta,
        });
      }

      await tx.variant.update({ where: { id: variant.id }, data: { stockOnHand: balanceAfter } });
      return tx.stockMovement.create({
        data: {
          tenantId,
          variantId: variant.id,
          delta: input.delta,
          reason: input.reason as MovementReason,
          balanceAfter,
          note: input.note,
        },
        include: { variant: { include: { product: true } } },
      });
    });

    await this.cache.invalidate(tenantId);
    await this.publishLevel(tenantId, movement.variantId);

    return {
      id: movement.id,
      variantId: movement.variantId,
      variantSku: movement.variant.sku,
      productName: movement.variant.product.name,
      delta: movement.delta,
      reason: movement.reason,
      balanceAfter: movement.balanceAfter,
      orderId: movement.orderId ?? undefined,
      note: movement.note ?? undefined,
      createdAt: movement.createdAt,
    };
  }

  async movements(tenantId: string, variantId: string | undefined, take = 50): Promise<StockMovementType[]> {
    const movements = await this.prisma.stockMovement.findMany({
      where: { tenantId, ...(variantId ? { variantId } : {}) },
      include: { variant: { include: { product: true } } },
      orderBy: { createdAt: 'desc' },
      take: Math.min(take, 200),
    });

    return movements.map((movement) => ({
      id: movement.id,
      variantId: movement.variantId,
      variantSku: movement.variant.sku,
      productName: movement.variant.product.name,
      delta: movement.delta,
      reason: movement.reason,
      balanceAfter: movement.balanceAfter,
      orderId: movement.orderId ?? undefined,
      note: movement.note ?? undefined,
      createdAt: movement.createdAt,
    }));
  }

  async levels(tenantId: string, lowStockOnly = false): Promise<StockLevelType[]> {
    const rows = await this.prisma.variant.findMany({
      where: { tenantId, product: { archived: false } },
      include: { product: true },
      orderBy: [{ stockOnHand: 'asc' }, { sku: 'asc' }],
    });

    return rows
      .map((variant) => ({
        variantId: variant.id,
        productId: variant.productId,
        productName: variant.product.name,
        variantName: variant.name,
        sku: variant.sku,
        stockOnHand: variant.stockOnHand,
        lowStockThreshold: variant.lowStockThreshold,
        lowStock: variant.stockOnHand <= variant.lowStockThreshold,
      }))
      .filter((row) => (lowStockOnly ? row.lowStock : true));
  }

  private async publishLevel(tenantId: string, variantId: string): Promise<void> {
    try {
      const variant = await this.prisma.variant.findUnique({
        where: { id: variantId },
        include: { product: true },
      });
      if (!variant) return;
      await this.pubSub.publish(channels.stockChanged(tenantId), {
        variantId: variant.id,
        sku: variant.sku,
        productName: variant.product.name,
        variantName: variant.name,
        stockOnHand: variant.stockOnHand,
        lowStockThreshold: variant.lowStockThreshold,
        lowStock: variant.stockOnHand <= variant.lowStockThreshold,
      });
    } catch (error) {
      this.logger.warn(`Could not publish stock event: ${(error as Error).message}`);
    }
  }
}
