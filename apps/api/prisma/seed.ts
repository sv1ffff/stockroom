import { MovementReason, OrderStatus, PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

/** Deterministic PRNG so two runs produce the same demo data. */
const makeRandom = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
};

interface ShopSeed {
  slug: string;
  name: string;
  currency: string;
  owner: { name: string; email: string };
  staff: { name: string; email: string };
  products: {
    sku: string;
    name: string;
    category: string;
    description: string;
    variants: { sku: string; name: string; priceCents: number; stock: number; threshold: number }[];
  }[];
}

const shops: ShopSeed[] = [
  {
    slug: 'nahas-lighting',
    name: 'Nahas Lighting',
    currency: 'EGP',
    owner: { name: 'Saif Fikry', email: 'owner@nahas.test' },
    staff: { name: 'Mona Adel', email: 'staff@nahas.test' },
    products: [
      {
        sku: 'NL-PND-01',
        name: 'Brass Pendant Light',
        category: 'Pendants',
        description: 'Hand-finished brass pendant with a fabric cord.',
        variants: [
          { sku: 'NL-PND-01-S', name: 'Small / 25 cm', priceCents: 145000, stock: 12, threshold: 4 },
          { sku: 'NL-PND-01-L', name: 'Large / 40 cm', priceCents: 195000, stock: 6, threshold: 3 },
        ],
      },
      {
        sku: 'NL-WLL-02',
        name: 'Cairo Wall Sconce',
        category: 'Wall lights',
        description: 'Up-and-down wall light for corridors and staircases.',
        variants: [
          { sku: 'NL-WLL-02-BK', name: 'Matte black', priceCents: 78000, stock: 24, threshold: 6 },
          { sku: 'NL-WLL-02-GD', name: 'Antique gold', priceCents: 86000, stock: 3, threshold: 6 },
        ],
      },
      {
        sku: 'NL-FLR-03',
        name: 'Reading Floor Lamp',
        category: 'Floor lamps',
        description: 'Adjustable arm, warm 3000K bulb included.',
        variants: [{ sku: 'NL-FLR-03', name: 'Standard', priceCents: 240000, stock: 5, threshold: 2 }],
      },
      {
        sku: 'NL-STR-04',
        name: 'LED Strip 5 m',
        category: 'Accessories',
        description: 'Warm-white strip with dimmer and adhesive backing.',
        variants: [
          { sku: 'NL-STR-04-WW', name: 'Warm white', priceCents: 32000, stock: 40, threshold: 10 },
          { sku: 'NL-STR-04-CW', name: 'Cool white', priceCents: 32000, stock: 8, threshold: 10 },
        ],
      },
      {
        sku: 'NL-BLB-05',
        name: 'Filament Bulb E27',
        category: 'Accessories',
        description: 'Vintage filament bulb, 6W, dimmable.',
        variants: [{ sku: 'NL-BLB-05', name: '6W', priceCents: 9500, stock: 60, threshold: 15 }],
      },
      {
        sku: 'NL-CHN-06',
        name: 'Rattan Ceiling Lamp',
        category: 'Pendants',
        description: 'Woven rattan shade, 45 cm diameter.',
        variants: [{ sku: 'NL-CHN-06', name: 'Natural', priceCents: 168000, stock: 2, threshold: 4 }],
      },
    ],
  },
  {
    slug: 'cairo-coffee',
    name: 'Cairo Coffee Roasters',
    currency: 'EGP',
    owner: { name: 'Youssef Kamal', email: 'owner@cairocoffee.test' },
    staff: { name: 'Dina Samir', email: 'staff@cairocoffee.test' },
    products: [
      {
        sku: 'CC-BEA-01',
        name: 'House Blend Beans',
        category: 'Beans',
        description: 'Chocolate and hazelnut, roasted weekly.',
        variants: [
          { sku: 'CC-BEA-01-250', name: '250 g', priceCents: 21000, stock: 30, threshold: 10 },
          { sku: 'CC-BEA-01-1KG', name: '1 kg', priceCents: 72000, stock: 9, threshold: 6 },
        ],
      },
      {
        sku: 'CC-BEA-02',
        name: 'Ethiopia Guji',
        category: 'Beans',
        description: 'Floral, bright, filter roast.',
        variants: [{ sku: 'CC-BEA-02-250', name: '250 g', priceCents: 26000, stock: 18, threshold: 6 }],
      },
      {
        sku: 'CC-BRW-03',
        name: 'V60 Dripper',
        category: 'Brewers',
        description: 'Ceramic cone dripper, size 02.',
        variants: [{ sku: 'CC-BRW-03', name: 'White', priceCents: 48000, stock: 7, threshold: 3 }],
      },
      {
        sku: 'CC-ACC-04',
        name: 'Paper Filters',
        category: 'Accessories',
        description: '100 unbleached filters, size 02.',
        variants: [{ sku: 'CC-ACC-04', name: '100 pcs', priceCents: 8000, stock: 45, threshold: 12 }],
      },
    ],
  },
];

const customerNames = [
  'Salma Hany', 'Omar Fathy', 'Nour El Din', 'Heba Adel', 'Karim Nabil', 'Aya Mostafa',
  'Tarek Aziz', 'Menna Sherif', 'Hassan Ali', 'Rana Fouad', 'Basel Wagih', 'Farida Tamer',
];
const payments = ['cash', 'instapay', 'card', 'cod'];
const statuses: OrderStatus[] = [
  OrderStatus.DELIVERED, OrderStatus.DELIVERED, OrderStatus.DELIVERED,
  OrderStatus.SHIPPED, OrderStatus.CONFIRMED, OrderStatus.PENDING, OrderStatus.CANCELLED,
];

async function seedShop(shop: ShopSeed, seedValue: number) {
  const random = makeRandom(seedValue);
  const passwordHash = await bcrypt.hash('stockroom123', 10);

  const tenant = await prisma.tenant.create({
    data: {
      name: shop.name,
      slug: shop.slug,
      currency: shop.currency,
      users: {
        create: [
          { name: shop.owner.name, email: shop.owner.email, passwordHash, role: Role.OWNER },
          { name: shop.staff.name, email: shop.staff.email, passwordHash, role: Role.STAFF },
        ],
      },
    },
  });

  const variants: { id: string; priceCents: number; stock: number; sku: string }[] = [];

  for (const product of shop.products) {
    const created = await prisma.product.create({
      data: {
        tenantId: tenant.id,
        sku: product.sku,
        name: product.name,
        category: product.category,
        description: product.description,
        variants: {
          create: product.variants.map((variant) => ({
            tenantId: tenant.id,
            sku: variant.sku,
            name: variant.name,
            priceCents: variant.priceCents,
            stockOnHand: variant.stock,
            lowStockThreshold: variant.threshold,
          })),
        },
      },
      include: { variants: true },
    });

    for (const variant of created.variants) {
      const opening = product.variants.find((item) => item.sku === variant.sku)!;
      variants.push({ id: variant.id, priceCents: variant.priceCents, stock: opening.stock, sku: variant.sku });
      await prisma.stockMovement.create({
        data: {
          tenantId: tenant.id,
          variantId: variant.id,
          delta: opening.stock,
          reason: MovementReason.RESTOCK,
          balanceAfter: opening.stock,
          note: 'Opening stock',
        },
      });
    }
  }

  const now = new Date();
  const ordersToCreate = 90;
  let orderNumber = 0;

  for (let index = 0; index < ordersToCreate; index += 1) {
    const monthsAgo = Math.floor(random() * 8);
    const createdAt = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 1 + Math.floor(random() * 26), 9 + Math.floor(random() * 9), Math.floor(random() * 60)),
    );
    const status = statuses[Math.floor(random() * statuses.length)];
    const lineCount = 1 + Math.floor(random() * 3);
    const chosen = new Set<number>();
    const lines: { variant: (typeof variants)[number]; quantity: number }[] = [];

    while (chosen.size < lineCount) {
      chosen.add(Math.floor(random() * variants.length));
    }
    for (const position of chosen) {
      const variant = variants[position];
      const quantity = 1 + Math.floor(random() * 2);
      if (variant.stock < quantity) continue;
      variant.stock -= quantity;
      lines.push({ variant, quantity });
    }
    if (!lines.length) continue;

    orderNumber += 1;
    const totalCents = lines.reduce((sum, line) => sum + line.quantity * line.variant.priceCents, 0);

    const order = await prisma.order.create({
      data: {
        tenantId: tenant.id,
        number: orderNumber,
        status,
        customerName: customerNames[Math.floor(random() * customerNames.length)],
        customerPhone: `010${String(10000000 + Math.floor(random() * 89999999)).slice(0, 8)}`,
        paymentMethod: payments[Math.floor(random() * payments.length)],
        totalCents,
        createdAt,
        updatedAt: createdAt,
        items: {
          create: lines.map((line) => ({
            tenantId: tenant.id,
            variantId: line.variant.id,
            quantity: line.quantity,
            unitPriceCents: line.variant.priceCents,
          })),
        },
      },
    });

    for (const line of lines) {
      const balanceAfter = line.variant.stock;
      await prisma.stockMovement.create({
        data: {
          tenantId: tenant.id,
          variantId: line.variant.id,
          delta: -line.quantity,
          reason: MovementReason.SALE,
          balanceAfter,
          orderId: order.id,
          createdAt,
        },
      });
      if (status === OrderStatus.CANCELLED) {
        line.variant.stock += line.quantity;
        await prisma.stockMovement.create({
          data: {
            tenantId: tenant.id,
            variantId: line.variant.id,
            delta: line.quantity,
            reason: MovementReason.RETURN,
            balanceAfter: line.variant.stock,
            orderId: order.id,
            note: `Order #${orderNumber} cancelled`,
            createdAt,
          },
        });
      }
    }
  }

  await prisma.tenant.update({ where: { id: tenant.id }, data: { orderSeq: orderNumber } });

  // Write the final balances back, so stock matches the ledger exactly.
  for (const variant of variants) {
    await prisma.variant.update({ where: { id: variant.id }, data: { stockOnHand: variant.stock } });
  }

  return { tenant, orders: orderNumber, products: shop.products.length };
}

async function main() {
  const existing = await prisma.tenant.count();
  if (existing > 0) {
    console.log('Database already has data — run `npx prisma migrate reset` first if you want a fresh seed.');
    return;
  }

  for (const [index, shop] of shops.entries()) {
    const result = await seedShop(shop, 1337 + index * 97);
    console.log(`Seeded ${shop.name}: ${result.products} products, ${result.orders} orders`);
  }

  console.log('Sign in with owner@nahas.test / stockroom123 (owner) or staff@nahas.test / stockroom123 (staff)');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
