import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

export default async function globalTeardown(): Promise<void> {
  const stateFile = join(__dirname, '.services.json');
  if (!existsSync(stateFile)) return;
  const state = JSON.parse(readFileSync(stateFile, 'utf8'));
  if (state.external) return;

  const postgres = (global as any).__postgres;
  const redis = (global as any).__redis;
  if (redis) await redis.stop().catch(() => undefined);
  if (postgres) await postgres.stop().catch(() => undefined);
}
