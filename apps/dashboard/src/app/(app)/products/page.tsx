'use client';

import { useEffect, useState } from 'react';
import { gql, money } from '@/lib/api';
import { Card, Empty, Spinner } from '@/components/ui';
import { Icon } from '@/components/icons';

const PRODUCTS = `query Products($search: String) {
  products(filter: { take: 50, search: $search }) {
    totalCount
    nodes {
      id name sku category totalStock priceFrom archived
      variants { id sku name stockOnHand lowStock priceCents }
    }
  }
}`;

export default function ProductsPage() {
  const [search, setSearch] = useState('');
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      gql(PRODUCTS, { search: search || null })
        .then((result) => {
          setData(result.products);
          setError(null);
        })
        .catch((err) => setError(err.message));
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Products</h1>
          <p className="mt-1 text-sm text-muted">
            {data ? `${data.totalCount} products` : 'Loading'} · catalogue reads are cached in Redis for 60s
          </p>
        </div>
        <label className="flex h-10 items-center gap-2 rounded-full bg-panel px-4 text-sm text-muted">
          <Icon.search className="h-4 w-4" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name or SKU"
            className="w-48 bg-transparent text-white placeholder:text-muted/70 focus:outline-none"
          />
        </label>
      </div>

      {error ? <div className="text-sm text-negative">{error}</div> : null}
      {!data ? <Spinner /> : null}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {data?.nodes.map((product: any) => (
          <Card key={product.id} className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-medium">{product.name}</p>
                <p className="text-[11px] text-muted">
                  {product.category} · {product.sku}
                </p>
              </div>
              <span className="rounded-full bg-white/5 px-2.5 py-1 text-[10px] text-white/60">
                from {money(product.priceFrom)}
              </span>
            </div>

            <div className="space-y-1.5">
              {product.variants.map((variant: any) => (
                <div key={variant.id} className="flex items-center justify-between text-[11px]">
                  <span className="truncate text-white/70">{variant.name}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 ${
                      variant.lowStock ? 'bg-negative/15 text-negative' : 'bg-white/5 text-white/60'
                    }`}
                  >
                    {variant.stockOnHand} in stock
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between border-t border-line pt-3 text-[11px] text-muted">
              <span>{product.totalStock} units total</span>
              <span>{product.variants.length} variants</span>
            </div>
          </Card>
        ))}
      </div>

      {data && data.nodes.length === 0 ? <Empty>No products match that search.</Empty> : null}
    </div>
  );
}
