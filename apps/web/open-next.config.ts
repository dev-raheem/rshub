import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import staticAssetsIncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache';

/**
 * OpenNext adapter config for Cloudflare Workers (Free plan friendly).
 * Prerendered pages and cached fetch data are served read-only from the Worker's static assets,
 * so no R2/KV is required. Data refreshes on every deploy. For on-demand revalidation later, switch
 * to the R2 incremental cache (paid R2 usage):
 *   import r2IncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache';
 */
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});
