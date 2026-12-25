import { Injectable, Logger } from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { DomainError } from '../common/errors';
import { channels } from '../events/channels';
import { PrismaService } from '../prisma/prisma.service';
import { CatalogCacheService } from '../products/catalog-cache.service';
import { RedisPubSub } from '../redis/redis-pubsub';
import { CreateOrderInput, OrderFilterInput } from './orders.inputs';
import { OrderConnection, OrderType } from './orders.types';

type OrderWithItems = Prisma.OrderGetPayload<{
  include: { items: { include: { variant: { include: { product: true } } } } };
}>;

interface LockedVariant {
  id: string;
  sku: string;
  name: string;
  priceCents: number;
  stockOnHand: number;
}

/** Legal status moves. A cancelled or delivered order is final. */
const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  CONFIRMED: [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
  SHIPPED: [OrderStatus.DELIVERED, OrderStatus.CANCELLED],
  DELIVERED: [],
  CANCELLED: [],
};

const toOrderType = (order: OrderWithItems): OrderType => ({
  id: order.id,
  number: order.number,
  status: order.status,
  customerName: order.customerName,
  customerPhone: order.customerPhone,
  paymentMethod: order.paymentMethod,
  note: order.note ?? undefined,
  totalCents: order.totalCents,
  itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
  createdAt: order.createdAt,
  updatedAt: order.updatedAt,
  items: order.items.map((item) => ({
    id: item.id,
    variantId: item.variantId,
    variantSku: item.variant.sku,
    variantName: item.variant.name,
    productName: item.variant.product.name,
    quantity: item.quantity,
    unitPriceCents: item.unitPriceCents,
    lineTotalCents: item.quantity * item.unitPriceCents,
  })),
});

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CatalogCacheService,
    private readonly pubSub: RedisPubSub,
  ) {}

  /**
   * Creates an order and takes its stock in one transaction. Variant rows are
   * locked in id order before the stock check, so two cashiers selling the last
   * unit at the same moment cannot both succeed, and the losing request gets
   * OUT_OF_STOCK instead of a negative balance.
   */
  async create(tenantId: string, input: CreateOrderInput, idempotencyKey?: string): Promise<OrderType> {
    const items = this.mergeItems(input.items);
    const requestHash = this.hashRequest(input, items);

    if (idempotencyKey) {
      const existing = await this.prisma.idempotencyKey.findUnique({
        where: { tenantId_key: { tenantId, key: idempotencyKey } },
      });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new DomainError(
            'IDEMPOTENCY_CONFLICT',
            'This idempotency key was already used with a different order payload',
          );
        }
        if (existing.orderId) {
          return this.findOne(tenantId, existing.orderId);
        }
      }
    }

    let orderId: string;
    try {
      orderId = await this.prisma.$transaction(
        async (tx) => {
          const [tenant] = await tx.$queryRaw<{ orderSeq: number }[]>`
            UPDATE "Tenant" SET "orderSeq" = "orderSeq" + 1
            WHERE id = ${tenantId}
            RETURNING "orderSeq"
          `;
          if (!tenant) throw new DomainError('NOT_FOUND', 'Shop not found');

          const variantIds = items.map((item) => item.variantId);
          const variants = await tx.$queryRaw<LockedVariant[]>`
            SELECT id, sku, name, "priceCents", "stockOnHand"
            FROM "Variant"
            WHERE "tenantId" = ${tenantId} AND id IN (${Prisma.join(variantIds)})
            ORDER BY id
            FOR UPDATE
          `;

          const byId = new Map(variants.map((variant) => [variant.id, variant]));
          const missing = variantIds.filter((id) => !byId.has(id));
          if (missing.length) {
            throw new DomainError('NOT_FOUND', `Unknown variant in this shop: ${missing.join(', ')}`, {
              variantIds: missing,
            });
          }

          const shortages = items
            .map((item) => {
              const variant = byId.get(item.variantId);
              return variant.stockOnHand < item.quantity
                ? {
                    variantId: variant.id,
                    sku: variant.sku,
                    requested: item.quantity,
                    available: variant.stockOnHand,
                  }
                : null;
            })
            .filter(Boolean);
          if (shortages.length) {
            throw new DomainError('OUT_OF_STOCK', 'Not enough stock to confirm this order', { shortages });
          }

          const lines = items.map((item) => {
            const variant = byId.get(item.variantId);
            return {
              variant,
              quantity: item.quantity,
              unitPriceCents: item.unitPriceCents ?? variant.priceCents,
            };
          });
          const totalCents = lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0);

          const order = await tx.order.create({
            data: {
              tenantId,
              number: tenant.orderSeq,
              customerName: input.customerName.trim(),
              customerPhone: input.customerPhone.trim(),
              paymentMethod: input.paymentMethod ?? 'cash',
              note: input.note,
              totalCents,
              items: {
                create: lines.map((line) => ({
                  tenantId,
                  variantId: line.variant.id,
                  quantity: line.quantity,
                  unitPriceCents: line.unitPriceCents,
                })),
              },
            },
          });

          for (const line of lines) {
            const balanceAfter = line.variant.stockOnHand - line.quantity;
            await tx.variant.update({
              where: { id: line.variant.id },
              data: { stockOnHand: balanceAfter },
            });
            await tx.stockMovement.create({
              data: {
                tenantId,
                variantId: line.variant.id,
                delta: -line.quantity,
                reason: 'SALE',
                balanceAfter,
                orderId: order.id,
              },
            });
          }

          if (idempotencyKey) {
            await tx.idempotencyKey.create({
              data: { tenantId, key: idempotencyKey, requestHash, orderId: order.id },
            });
          }

          return order.id;
        },
        { timeout: 15_000, isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error) {
      // Two identical requests racing: the loser reads the winner's order.
      if (
        idempotencyKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.idempotencyKey.findUnique({
          where: { tenantId_key: { tenantId, key: idempotencyKey } },
        });
        if (existing?.orderId) return this.findOne(tenantId, existing.orderId);
      }
      throw error;
    }

    const order = await this.findOne(tenantId, orderId);
    await this.cache.invalidate(tenantId);
    await this.publishOrder(order, channels.orderCreated(tenantId));
    await this.publishStock(tenantId, order.items.map((item) => item.variantId));
    return order;
  }

  async updateStatus(tenantId: string, orderId: string, status: OrderStatus): Promise<OrderType> {
    const current = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: { items: true },
    });
    if (!current) throw new DomainError('NOT_FOUND', 'Order not found in this shop');

    if (current.status === status) return this.findOne(tenantId, orderId);

    const allowed = ALLOWED_TRANSITIONS[current.status];
    if (!allowed.includes(status)) {
      throw new DomainError(
        'INVALID_TRANSITION',
        `An order that is ${current.status} cannot become ${status}`,
        { from: current.status, to: status, allowed },
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({ where: { id: orderId }, data: { status } });

      // Cancelling puts the reserved units back on the shelf, with a movement
      // per line so the ledger still explains every unit.
      if (status === OrderStatus.CANCELLED) {
        const variantIds = current.items.map((item) => item.variantId);
        const variants = await tx.$queryRaw<LockedVariant[]>`
          SELECT id, sku, name, "priceCents", "stockOnHand"
          FROM "Variant"
          WHERE "tenantId" = ${tenantId} AND id IN (${Prisma.join(variantIds)})
          ORDER BY id
          FOR UPDATE
        `;
        const byId = new Map(variants.map((variant) => [variant.id, variant]));

        for (const item of current.items) {
          const variant = byId.get(item.variantId);
          if (!variant) continue;
          const balanceAfter = variant.stockOnHand + item.quantity;
          await tx.variant.update({ where: { id: item.variantId }, data: { stockOnHand: balanceAfter } });
          await tx.stockMovement.create({
            data: {
              tenantId,
              variantId: item.variantId,
              delta: item.quantity,
              reason: 'RETURN',
              balanceAfter,
              orderId,
              note: `Order #${current.number} cancelled`,
            },
          });
        }
      }
    });

    const order = await this.findOne(tenantId, orderId);
    await this.cache.invalidate(tenantId);
    await this.publishOrder(order, channels.orderUpdated(tenantId));
    if (status === OrderStatus.CANCELLED) {
      await this.publishStock(tenantId, order.items.map((item) => item.variantId));
    }
    return order;
  }

  async list(tenantId: string, filter: OrderFilterInput = {}): Promise<OrderConnection> {
    const take = Math.min(filter.take ?? 20, 100);
    const skip = filter.skip ?? 0;

    const where: Prisma.OrderWhereInput = { tenantId };
    if (filter.status) where.status = filter.status;
    if (filter.search?.trim()) {
      const search = filter.search.trim();
      const asNumber = Number.parseInt(search, 10);
      where.OR = [
        { customerName: { contains: search, mode: 'insensitive' } },
        { customerPhone: { contains: search } },
        ...(Number.isFinite(asNumber) ? [{ number: asNumber }] : []),
      ];
    }

    const [nodes, totalCount, grouped] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: { items: { include: { variant: { include: { product: true } } } } },
        orderBy: [{ createdAt: 'desc' }, { number: 'desc' }],
        take,
        skip,
      }),
      this.prisma.order.count({ where }),
      this.prisma.order.groupBy({ by: ['status'], where: { tenantId }, _count: { _all: true } }),
    ]);

    const counts = new Map(grouped.map((row) => [row.status, row._count._all]));
    return {
      nodes: nodes.map(toOrderType),
      totalCount,
      countsByStatus: Object.values(OrderStatus).map((status) => ({
        status,
        count: counts.get(status) ?? 0,
      })),
    };
  }

  async findOne(tenantId: string, id: string): Promise<OrderType> {
    const order = await this.prisma.order.findFirst({
      where: { id, tenantId },
      include: { items: { include: { variant: { include: { product: true } } } } },
    });
    if (!order) throw new DomainError('NOT_FOUND', 'Order not found in this shop');
    return toOrderType(order);
  }

  /** Same variant twice in one payload becomes one line, so stock is checked once. */
  private mergeItems(items: CreateOrderInput['items']) {
    const merged = new Map<string, { variantId: string; quantity: number; unitPriceCents?: number }>();
    for (const item of items) {
      const existing = merged.get(item.variantId);
      if (existing) {
        existing.quantity += item.quantity;
        if (existing.unitPriceCents !== item.unitPriceCents) existing.unitPriceCents = undefined;
      } else {
        merged.set(item.variantId, { ...item });
      }
    }
    return [...merged.values()].sort((a, b) => a.variantId.localeCompare(b.variantId));
  }

  private hashRequest(input: CreateOrderInput, items: ReturnType<OrdersService['mergeItems']>): string {
    return createHash('sha256')
      .update(
        JSON.stringify({
          customerName: input.customerName.trim(),
          customerPhone: input.customerPhone.trim(),
          paymentMethod: input.paymentMethod ?? 'cash',
          note: input.note ?? null,
          items,
        }),
      )
      .digest('hex');
  }

  private async publishOrder(order: OrderType, channel: string): Promise<void> {
    try {
      await this.pubSub.publish(channel, order);
    } catch (error) {
      this.logger.warn(`Could not publish order event: ${(error as Error).message}`);
    }
  }

  private async publishStock(tenantId: string, variantIds: string[]): Promise<void> {
    try {
      const variants = await this.prisma.variant.findMany({
        where: { tenantId, id: { in: variantIds } },
        include: { product: true },
      });
      for (const variant of variants) {
        await this.pubSub.publish(channels.stockChanged(tenantId), {
          variantId: variant.id,
          sku: variant.sku,
          productName: variant.product.name,
          variantName: variant.name,
          stockOnHand: variant.stockOnHand,
          lowStockThreshold: variant.lowStockThreshold,
          lowStock: variant.stockOnHand <= variant.lowStockThreshold,
        });
      }
    } catch (error) {
      this.logger.warn(`Could not publish stock event: ${(error as Error).message}`);
    }
  }
}
