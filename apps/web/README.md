# RSHUB website (`@rshub/web`)

Next.js 16 App Router app with three surfaces: the storefront, RSHUB Admin (`/admin`) and RSHUB Seller
(`/seller`). The browser calls the NestJS API same-origin through `/api/v1/*`.

```bash
pnpm --filter @rshub/web dev        # http://localhost:3000 (API_URL defaults to http://localhost:4000)
pnpm --filter @rshub/web test       # vitest
pnpm --filter @rshub/web typecheck
pnpm --filter @rshub/web build      # standalone server in .next/standalone
```

Production: the Next.js server runs on the API machine behind the Cloudflare edge worker (`worker.ts`,
`wrangler.jsonc`, `pnpm edge:assets` / `pnpm edge:deploy`). Release with `scripts/release-mac.sh`;
see [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md) sections 0 and 3.
