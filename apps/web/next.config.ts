import type { NextConfig } from 'next';

const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const isDev = process.env.NODE_ENV !== 'production';
/** Cloudflare Workers build (OpenNext). Cache Components aren't supported there yet, so the
 *  cache layer is swapped for the classic fetch/ISR implementation (src/lib/cached.cloudflare.ts). */
const isCloudflare = process.env.DEPLOY_TARGET === 'cloudflare';

/** Image hosts: the API (local media) + optional S3/CDN public base. */
const remotePatterns: NonNullable<NonNullable<NextConfig['images']>['remotePatterns']> = [];
for (const base of [API_URL, process.env.MEDIA_BASE_URL]) {
  if (!base) continue;
  try {
    const u = new URL(base);
    remotePatterns.push({ protocol: u.protocol.replace(':', '') as 'http' | 'https', hostname: u.hostname, port: u.port, pathname: '/**' });
  } catch {
    /* ignore invalid */
  }
}

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} https://checkout.razorpay.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http://localhost:4000",
  "font-src 'self' data:",
  `connect-src 'self' https://*.razorpay.com${isDev ? ' ws: http://localhost:4000' : ''}`,
  'frame-src https://*.razorpay.com',
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

const nextConfig: NextConfig = {
  cacheComponents: !isCloudflare,
  partialPrefetching: !isCloudflare,
  poweredByHeader: false,
  transpilePackages: ['@rshub/shared'],
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
    },
    // Platform extensions: on Cloudflare builds `foo.cloudflare.ts` wins over `foo.ts` (src/lib/cached).
    ...(isCloudflare ? { resolveExtensions: ['.cloudflare.tsx', '.cloudflare.ts', '.tsx', '.ts', '.jsx', '.js', '.mjs', '.json'] } : {}),
  },
  images: {
    remotePatterns,
    formats: ['image/avif', 'image/webp'],
    // Local development serves media from the API on localhost; production media comes from S3/CDN.
    dangerouslyAllowLocalIP: isDev,
    // Cloudflare Workers Free plan has no Images binding: serve images as-is (the API already stores WebP).
    unoptimized: isCloudflare,
  },
  /** Browser → same-origin /api/v1/* → NestJS API (first-party cookies, simple CSRF). */
  async rewrites() {
    return [
      { source: '/api/v1/:path*', destination: `${API_URL}/api/v1/:path*` },
      { source: '/media/:path*', destination: `${API_URL}/media/:path*` },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self), payment=(self "https://checkout.razorpay.com")' },
          ...(isDev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' }]),
        ],
      },
    ];
  },
};

export default nextConfig;
