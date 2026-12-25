import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

// The global setup starts services and leaves their URLs behind for the workers.
const generated = join(__dirname, '.env.generated');
if (existsSync(generated)) {
  for (const line of readFileSync(generated, 'utf8').split('\n')) {
    const [key, ...rest] = line.split('=');
    if (key && rest.length) process.env[key] = rest.join('=');
  }
}

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? 'e2e-access-secret';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET ?? 'e2e-refresh-secret';
process.env.RATE_LIMIT_PER_MINUTE = process.env.RATE_LIMIT_PER_MINUTE ?? '1000';
