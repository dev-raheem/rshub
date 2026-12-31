#!/bin/zsh
# Deploy RSHUB to Netlify (docs/DEPLOYMENT.md §0):
#   1. Database migrations (Prisma) on the hosted Postgres (Neon)
#   2. API      → Netlify project "rshub-api" (Netlify Function + Netlify Blobs)
#   3. Website  → Netlify project "rshub-918" (Next.js; proxies /api/v1 and /media to the API project)
# Usage:  scripts/deploy-netlify.sh          # draft deploys (preview URLs)
#         scripts/deploy-netlify.sh --prod   # production
# Needs ~/.rshub-netlify/db.env (chmod 600) with DATABASE_URL for migrations; never commit it.
set -euo pipefail
ROOT=${0:A:h:h}
cd "$ROOT"
FLAGS=()
[[ ${1:-} == "--prod" ]] && FLAGS=(--prod)
DB_ENV=$HOME/.rshub-netlify/db.env

if [[ ${#FLAGS[@]} -gt 0 ]]; then
  print -P "%F{cyan}▶ Migrations (hosted Postgres)%f"
  (set -a; source "$DB_ENV"; set +a; pnpm --filter @rshub/api db:deploy)
fi

print -P "%F{cyan}▶ API (rshub-api)%f"
netlify deploy --build --filter @rshub/api "${FLAGS[@]}" --message "API $(git rev-parse --short HEAD)"
print -P "%F{cyan}▶ Website (rshub-918)%f"
netlify deploy --build --filter @rshub/web "${FLAGS[@]}" --message "Web $(git rev-parse --short HEAD)"
