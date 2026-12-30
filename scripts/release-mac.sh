#!/bin/zsh
# Release RSHUB to the free production setup: API + website on this Mac, Cloudflare edge worker in front.
# See docs/DEPLOYMENT.md §0. Run from a clean checkout of the branch you want live:
#   scripts/release-mac.sh            # API + web + edge
#   SKIP_API=1 scripts/release-mac.sh # web + edge only
set -euo pipefail
setopt null_glob

ROOT=${0:A:h:h}
PROD=$HOME/.rshub-prod
SITE_URL=${SITE_URL:-https://rshub-web.raheemkhan458.workers.dev}
BUILD_DB=postgresql://build:build@localhost:5432/build # prisma.config.ts needs a URL even to generate
UID_NUM=$(id -u)

step() { print -P "%F{cyan}▶ $1%f"; }
wait_for() { # url, label
  for _ in {1..30}; do curl -sf -o /dev/null "$1" && { print "  $2 is up"; return 0; }; sleep 1; done
  print -P "%F{red}  $2 did not come up — check $PROD/logs%f"; return 1
}
restart() { # launchd label, fallback hint
  if launchctl print "gui/$UID_NUM/$1" >/dev/null 2>&1; then launchctl kickstart -k "gui/$UID_NUM/$1"
  else print -P "%F{yellow}  $1 is not a launchd service yet — restart it yourself ($2)%f"; fi
}

cd "$ROOT"
step "Build shared + API"
DATABASE_URL=$BUILD_DB pnpm --filter @rshub/shared build
DATABASE_URL=$BUILD_DB pnpm --filter @rshub/api build

if [[ -z ${SKIP_API:-} ]]; then
  step "API release → $PROD/app"
  rm -rf "$PROD/app.new"
  pnpm deploy --legacy --filter @rshub/api --prod "$PROD/app.new" # package.json "files": dist + Prisma schema/migrations
  step "Migrations (rshub_prod)"
  (set -a; source "$PROD/api.env"; set +a; pnpm --filter @rshub/api db:deploy)
  rm -rf "$PROD/app.prev"; [[ -d $PROD/app ]] && mv "$PROD/app" "$PROD/app.prev"; mv "$PROD/app.new" "$PROD/app"
  restart com.rshub.api "$PROD/run-api.sh"
  sleep 2; wait_for http://127.0.0.1:4100/health API
fi

step "Website build (Next.js standalone)"
(cd apps/web && rm -rf .next && API_URL=http://127.0.0.1:4100 NEXT_PUBLIC_SITE_URL=$SITE_URL MEDIA_BASE_URL=$SITE_URL pnpm exec next build)
step "Website release → $PROD/web"
rm -rf "$PROD/web.new"
cp -R apps/web/.next/standalone "$PROD/web.new"
mkdir -p "$PROD/web.new/apps/web/.next"
cp -R apps/web/.next/static "$PROD/web.new/apps/web/.next/static"
cp -R apps/web/public "$PROD/web.new/apps/web/public"
rm -f "$PROD"/web.new/apps/web/.env*
rm -rf "$PROD/web.prev"; [[ -d $PROD/web ]] && mv "$PROD/web" "$PROD/web.prev"; mv "$PROD/web.new" "$PROD/web"
restart com.rshub.web "$PROD/run-web.sh"
sleep 2; wait_for http://127.0.0.1:3200/ "Website" || true

step "Edge worker + static assets (Cloudflare)"
(cd apps/web && pnpm edge:assets)
# Skew protection: keep the previous build's hashed files too, so pages rendered just before (or right
# after) the switch never point at a chunk that no longer exists.
if [[ -d $PROD/web.prev/apps/web/.next/static ]]; then
  cp -Rn "$PROD/web.prev/apps/web/.next/static/." apps/web/.edge-assets/_next/static/ 2>/dev/null || true
fi
(cd apps/web && WRANGLER_HIDE_BANNER=true pnpm exec wrangler deploy)
step "Done: $SITE_URL"
