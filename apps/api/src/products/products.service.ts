import { Injectable } from '@nestjs/common';
import { Prisma, Product, Variant } from '@prisma/client';
import { DomainError } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';
import { CatalogCacheService } from './catalog-cache.service';
import { CreateProductInput, ProductFilterInput, UpdateProductInput, VariantInput } from './products.inputs';
import { ProductConnection, ProductType, VariantType } from './products.types';

type ProductWithVariants = Product & { variants: Variant[] };

export const toVariantType = (variant: Variant): VariantType => ({
  id: variant.id,
  productId: variant.productId,
  sku: variant.sku,
  name: variant.name,
  priceCents: variant.priceCents,
  stockOnHand: variant.stockOnHand,
  lowStockThreshold: variant.lowStockThreshold,
  lowStock: variant.stockOnHand <= variant.lowStockThreshold,
});

export const toProductType = (product: ProductWithVariants): ProductType => ({
  id: product.id,
  sku: product.sku,
  name: product.name,
  category: product.category,
  description: product.description ?? undefined,
  archived: product.archived,
  createdAt: product.createdAt,
  updatedAt: product.updatedAt,
  variants: product.variants.map(toVariantType),
  totalStock: product.variants.reduce((sum, variant) => sum + variant.stockOnHand, 0),
  priceFrom: product.variants.length ? Math.min(...product.variants.map((variant) => variant.priceCents)) : 0,
});

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CatalogCacheService,
  ) {}

  async list(tenantId: string, filter: ProductFilterInput = {}): Promise<ProductConnection> {
    const normalized = {
      take: Math.min(filter.take ?? 20, 100),
      cursor: filter.cursor ?? null,
      search: filter.search?.trim() || null,
      category: filter.category?.trim() || null,
      lowStockOnly: Boolean(filter.lowStockOnly),
      includeArchived: Boolean(filter.includeArchived),
    };

    const cached = await this.cache.get<ProductConnection>(tenantId, normalized);
    if (cached) return this.reviveDates(cached);

    const where: Prisma.ProductWhereInput = { tenantId };

    if (!normalized.includeArchived) where.archived = false;
    if (normalized.category) where.category = normalized.category;
    if (normalized.search) {
      where.OR = [
        { name: { contains: normalized.search, mode: 'insensitive' } },
        { sku: { contains: normalized.search, mode: 'insensitive' } },
        { variants: { some: { sku: { contains: normalized.search, mode: 'insensitive' } } } },
      ];
    }
    if (normalized.lowStockOnly) {
      // Prisma cannot compare two columns, so the low-stock id set comes from SQL.
      const rows = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT DISTINCT p.id
        FROM "Product" p
        JOIN "Variant" v ON v."productId" = p.id
        WHERE p."tenantId" = ${tenantId}
          AND p.archived = false
          AND v."stockOnHand" <= v."lowStockThreshold"
      `;
      where.id = { in: rows.map((row) => row.id) };
    }

    const [rows, totalCount] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: { variants: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: normalized.take + 1,
        ...(normalized.cursor ? { cursor: { id: normalized.cursor }, skip: 1 } : {}),
      }),
      this.prisma.product.count({ where }),
    ]);

    const hasNextPage = rows.length > normalized.take;
    const page = hasNextPage ? rows.slice(0, normalized.take) : rows;
    const connection: ProductConnection = {
      nodes: page.map(toProductType),
      pageInfo: {
        hasNextPage,
        endCursor: hasNextPage ? page[page.length - 1]?.id : undefined,
      },
      totalCount,
    };

    await this.cache.set(tenantId, normalized, connection);
    return connection;
  }

  async findOne(tenantId: string, id: string): Promise<ProductType> {
    const product = await this.prisma.product.findFirst({
      where: { id, tenantId },
      include: { variants: true },
    });
    if (!product) throw new DomainError('NOT_FOUND', 'Product not found in this shop');
    return toProductType(product);
  }

  async create(tenantId: string, input: CreateProductInput): Promise<ProductType> {
    const variantSkus = input.variants.map((variant) => variant.sku);
    if (new Set(variantSkus).size !== variantSkus.length) {
      throw new DomainError('VALIDATION', 'Variant SKUs must be unique inside a product');
    }

    const product = await this.prisma
      .$transaction(async (tx) => {
        const created = await tx.product.create({
          data: {
            tenantId,
            sku: input.sku,
            name: input.name,
            category: input.category,
            description: input.description,
            variants: {
              create: input.variants.map((variant) => ({
                tenantId,
                sku: variant.sku,
                name: variant.name,
                priceCents: variant.priceCents,
                stockOnHand: variant.stockOnHand ?? 0,
                lowStockThreshold: variant.lowStockThreshold ?? 5,
              })),
            },
          },
          include: { variants: true },
        });

        // Opening stock is part of the ledger: every unit in the system has a movement.
        const opening = created.variants.filter((variant) => variant.stockOnHand > 0);
        if (opening.length) {
          await tx.stockMovement.createMany({
            data: opening.map((variant) => ({
              tenantId,
              variantId: variant.id,
              delta: variant.stockOnHand,
              reason: 'RESTOCK',
              balanceAfter: variant.stockOnHand,
              note: 'Opening stock',
            })),
          });
        }

        return created;
      })
      .catch((error) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new DomainError('CONFLICT', 'A product or variant with that SKU already exists in this shop');
        }
        throw error;
      });

    await this.cache.invalidate(tenantId);
    return toProductType(product);
  }

  async update(tenantId: string, id: string, input: UpdateProductInput): Promise<ProductType> {
    await this.findOne(tenantId, id);
    const product = await this.prisma.product.update({
      where: { id },
      data: {
        name: input.name,
        category: input.category,
        description: input.description,
        archived: input.archived,
      },
      include: { variants: true },
    });
    await this.cache.invalidate(tenantId);
    return toProductType(product);
  }

  async addVariant(tenantId: string, productId: string, input: VariantInput): Promise<ProductType> {
    await this.findOne(tenantId, productId);
    await this.prisma
      .$transaction(async (tx) => {
        const variant = await tx.variant.create({
          data: {
            tenantId,
            productId,
            sku: input.sku,
            name: input.name,
            priceCents: input.priceCents,
            stockOnHand: input.stockOnHand ?? 0,
            lowStockThreshold: input.lowStockThreshold ?? 5,
          },
        });
        if (variant.stockOnHand > 0) {
          await tx.stockMovement.create({
            data: {
              tenantId,
              variantId: variant.id,
              delta: variant.stockOnHand,
              reason: 'RESTOCK',
              balanceAfter: variant.stockOnHand,
              note: 'Opening stock',
            },
          });
        }
      })
      .catch((error) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new DomainError('CONFLICT', 'A variant with that SKU already exists in this shop');
        }
        throw error;
      });

    await this.cache.invalidate(tenantId);
    return this.findOne(tenantId, productId);
  }

  /** Cached pages hold ISO strings; GraphQL expects real Dates back. */
  private reviveDates(connection: ProductConnection): ProductConnection {
    return {
      ...connection,
      nodes: connection.nodes.map((node) => ({
        ...node,
        createdAt: new Date(node.createdAt),
        updatedAt: new Date(node.updatedAt),
      })),
    };
  }
}
