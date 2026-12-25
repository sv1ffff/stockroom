'use client';

import { useCallback, useEffect, useState } from 'react';
import { gql } from '@/lib/api';
import { liveClient } from '@/lib/live';
import { Card, Empty, SectionTitle, Spinner } from '@/components/ui';

const LEVELS = `query Levels($lowStockOnly: Boolean) {
  stockLevels(lowStockOnly: $lowStockOnly) { variantId productName variantName sku stockOnHand lowStockThreshold lowStock }
}`;

const MOVEMENTS = `query Movements { stockMovements(take: 12) { id productName variantSku delta reason balanceAfter createdAt } }`;

export default function StockPage() {
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [levels, setLevels] = useState<any[] | null>(null);
  const [movements, setMovements] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [bump, setBump] = useState(0);

  const load = useCallback(async () => {
    try {
      const [levelData, movementData] = await Promise.all([
        gql(LEVELS, { lowStockOnly }),
        gql(MOVEMENTS),
      ]);
      setLevels(levelData.stockLevels);
      setMovements(movementData.stockMovements);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [lowStockOnly]);

  useEffect(() => {
    void load();
  }, [load, bump]);

  useEffect(() => {
    let dispose: (() => void) | undefined;
    void liveClient().then((client) =>
      client.subscribe(
        { query: `subscription { stockChanged { variantId stockOnHand lowStock } }` },
        { next: () => setBump((value) => value + 1), error: () => undefined, complete: () => undefined },
      ),
    );
    return () => dispose?.();
  }, []);

  const restock = async (variantId: string) => {
    const raw = window.prompt('How many units arrived?');
    const delta = Number(raw);
    if (!Number.isFinite(delta) || delta <= 0) return;
    try {
      await gql(
        `mutation Adjust($input: AdjustStockInput!) { adjustStock(input: $input) { id balanceAfter } }`,
        { input: { variantId, delta, reason: 'RESTOCK', note: 'Dashboard restock' } },
      );
      setBump((value) => value + 1);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Stock board</h1>
          <p className="mt-1 text-sm text-muted">Every balance below is the sum of the movements in the ledger.</p>
        </div>
        <button
          onClick={() => setLowStockOnly((value) => !value)}
          className={`h-10 rounded-full px-4 text-xs ${
            lowStockOnly ? 'bg-negative/20 text-negative' : 'bg-panel text-white/70'
          }`}
        >
          {lowStockOnly ? 'Showing low stock' : 'Low stock only'}
        </button>
      </div>

      {error ? <div className="text-sm text-negative">{error}</div> : null}
      {!levels ? <Spinner /> : null}

      <div className="grid gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <SectionTitle hint="live">Balances</SectionTitle>
          <div className="space-y-1.5">
            {levels?.map((level) => (
              <div
                key={level.variantId}
                className="flex items-center justify-between gap-3 rounded-2xl bg-panel-2 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm">{level.productName}</p>
                  <p className="text-[11px] text-muted">
                    {level.variantName} · {level.sku}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] ${
                      level.lowStock ? 'bg-negative/15 text-negative' : 'bg-white/5 text-white/70'
                    }`}
                  >
                    {level.stockOnHand} / {level.lowStockThreshold}
                  </span>
                  <button
                    onClick={() => restock(level.variantId)}
                    className="rounded-full bg-accent/20 px-3 py-1 text-[11px] text-accent-soft"
                  >
                    Restock
                  </button>
                </div>
              </div>
            ))}
            {levels && levels.length === 0 ? <Empty>Nothing low on stock.</Empty> : null}
          </div>
        </Card>

        <Card className="xl:col-span-5">
          <SectionTitle hint="latest 12">Ledger</SectionTitle>
          <div className="space-y-1.5">
            {movements.map((movement) => (
              <div key={movement.id} className="flex items-center justify-between gap-2 rounded-2xl bg-panel-2 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-[12px] text-white/85">{movement.productName}</p>
                  <p className="text-[10px] text-muted">
                    {movement.variantSku} · {movement.reason}
                  </p>
                </div>
                <div className="text-right">
                  <p className={`text-[12px] ${movement.delta > 0 ? 'text-positive' : 'text-negative'}`}>
                    {movement.delta > 0 ? '+' : ''}
                    {movement.delta}
                  </p>
                  <p className="text-[10px] text-muted">→ {movement.balanceAfter}</p>
                </div>
              </div>
            ))}
            {movements.length === 0 ? <Empty>No movements yet.</Empty> : null}
          </div>
        </Card>
      </div>
    </div>
  );
}
