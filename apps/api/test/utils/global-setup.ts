/**
 * Brings up the services the e2e suite needs.
 *
 * CI provides DATABASE_URL and REDIS_URL (service containers), so nothing is
 * started there. On a machine without Docker, an embedded Postgres and an
 * in-process Redis are started instead and torn down afterwards.
 */
import { execSync } from 'child_process';
import { writeFileSync } from 'fs';
import { join } from 'path';

const STATE_FILE = join(__dirname, '.services.json');

export default async function globalSetup(): Promise<void> {
  if (process.env.DATABASE_URL && process.env.REDIS_URL) {
    execSync('npx prisma migrate deploy', { stdio: 'inherit', env: process.env });
    writeFileSync(STATE_FILE, JSON.stringify({ external: true }));
    return;
  }

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const EmbeddedPostgres = require('embedded-postgres').default;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RedisMemoryServer } = require('redis-memory-server');

  const dataDir = join(__dirname, '.pgdata');
  const postgres = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port: 55433,
    persistent: false,
  });

  await postgres.initialise();
  await postgres.start();
  await postgres.createDatabase('stockroom_test');

  const redis = await RedisMemoryServer.create({ instance: { port: 56380 } });

  const databaseUrl = 'postgresql://postgres:postgres@localhost:55433/stockroom_test?schema=public';
  const redisUrl = `redis://${await redis.getHost()}:${await redis.getPort()}`;

  writeFileSync(STATE_FILE, JSON.stringify({ external: false, redisPort: await redis.getPort() }));

  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });

  process.env.DATABASE_URL = databaseUrl;
  process.env.REDIS_URL = redisUrl;
  writeFileSync(join(__dirname, '.env.generated'), `DATABASE_URL=${databaseUrl}\nREDIS_URL=${redisUrl}\n`);

  (global as any).__postgres = postgres;
  (global as any).__redis = redis;
}
