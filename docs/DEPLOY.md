# Deploy notes

The API needs a Postgres, a Redis and somewhere to run Node. The setup below uses free tiers only; if a provider asks for a card, pick another one.

| Piece | Provider | Free tier |
| --- | --- | --- |
| Postgres | [Neon](https://neon.tech) | 0.5 GB, one project |
| Redis | [Upstash](https://upstash.com) | 10k commands/day, one database |
| API (Docker) | anywhere that runs a container | the image is published to `ghcr.io/sv1ffff/stockroom/api` |
| API (serverless) | [Vercel](https://vercel.com) | Hobby plan, no card |
| Dashboard | Cloudflare Pages | static, unlimited requests |

## 1. Postgres — Neon

1. Create a project, copy the **pooled** connection string.
2. It looks like `postgresql://user:pass@ep-xxx-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require`.

Apply the schema and the demo data from your machine:

```bash
cd apps/api
DATABASE_URL="<neon-url>" npx prisma migrate deploy
DATABASE_URL="<neon-url>" npm run seed
```

## 2. Redis — Upstash

1. Create a database, open the **Connect** panel and copy the TLS URL: `rediss://default:<password>@<name>.upstash.io:6379`.

## 3a. API — Vercel (what the demo runs)

```bash
cd apps/api
vercel link --project stockroom-api
vercel env add DATABASE_URL production    # repeat for REDIS_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET
vercel deploy --prod
```

`vercel.json` points every path at `api/index.js`, which boots the Nest application on Express
once per cold start; `vercel-build` runs `prisma generate` and `nest build` first. Health check:
`/health`.

A serverless function cannot hold a `graphql-ws` connection, so the dashboard falls back to
polling there (see the README's Deploy section). Locally and in Docker the real subscription
runs.

## 3b. API — any Docker host

```bash
docker build -t stockroom-api apps/api
docker run -p 4000:4000 --env-file .env stockroom-api
```

Or use the published image: `ghcr.io/sv1ffff/stockroom/api:latest`. Health check `/health`.

Render's free web service asks for a card at creation time, which is why it is not listed here.

## 4. Dashboard — Cloudflare Pages

```bash
cd apps/dashboard
npm install
NEXT_PUBLIC_API_URL=https://<api-host> npm run build
npx wrangler pages deploy out --project-name stockroom
```

The API URL is also read at runtime from `/config.json`, so a deployment can be repointed without rebuilding:

```json
{ "apiUrl": "https://<api-host>" }
```

Point the custom domain at the Pages project (`stockroom.saiff.cyou` → CNAME `stockroom-<id>.pages.dev`).
