# Deploy notes

The API needs three free services. None of them require a card; if one asks for one, stop and pick another provider.

| Piece | Provider | Free tier |
| --- | --- | --- |
| Postgres | [Neon](https://neon.tech) | 0.5 GB, one project |
| Redis | [Upstash](https://upstash.com) | 10k commands/day, one database |
| API (Docker) | [Render](https://render.com) | free web service, sleeps after inactivity |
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

## 3. API — Render

1. New → Blueprint → point it at this repository. `render.yaml` at the root describes the service.
2. Set `DATABASE_URL` and `REDIS_URL` from steps 1 and 2.
3. Deploy. The service builds `apps/api/Dockerfile` and health-checks `/health`.

Free instances sleep after ~15 minutes without traffic; the first request afterwards takes a few seconds.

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
