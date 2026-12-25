# RSHUB web conventions (apps/web)

This applies to the storefront, RSHUB Admin (`/admin`) and RSHUB Seller (`/seller`). Read it before
writing web code.

## Stack facts (verified on the installed versions)

- **Next.js 16.5.3, App Router, React 19.3, TypeScript.** Bundled docs live in
  `apps/web/node_modules/next/dist/docs/`; read the relevant page before using an API.
  - **Cache Components is ON** (`cacheComponents: true`, `partialPrefetching: true`). Cached data uses
    `'use cache'` + `cacheLife()` + `cacheTag()`. Anything reading `cookies()`, `headers()`,
    `searchParams` or uncached fetches must render inside `<Suspense>`, otherwise the build fails
    with a "blocking route" error.
  - Middleware is now **`proxy.ts`**. Use it only for optimistic redirects, never for real authorization.
  - Page and layout props are typed with the global helpers `PageProps<'/p/[slug]'>` and
    `LayoutProps<'/'>`. `params` and `searchParams` are **Promises** (`const { slug } = await props.params`).
    After adding routes, run `npx next typegen` so these types exist.
  - `revalidateTag(tag, 'max')` takes two arguments.
- **Tailwind CSS v4.** Design tokens are in `src/app/globals.css` under `@theme`:
  - Colour scales: `brand-*` (Royal Blue, primary is `brand-600`), `accent-*` (Vibrant Orange,
    CTA is `accent-500`), `navy-*` (Dark Navy text and headers, `navy-900`), plus `success-*`,
    `warning-*` and `danger-*`.
  - Fonts: `font-display` (Plus Jakarta Sans, headings) and `font-sans` (Inter).
  - Effects: shadows `shadow-card`, `shadow-card-hover` and `shadow-pop`; animations `animate-fade-in`,
    `animate-slide-up`, `animate-pop` and `animate-shimmer`.
  - Utilities: `.skeleton`, `.container-page` (max width 1320 px, responsive padding) and `.no-scrollbar`.
- Libraries are already installed; **never run pnpm add or install**:
  - `@tanstack/react-query` (client data), `react-hook-form` + `@hookform/resolvers` (forms; use zod
    schemas from `@rshub/shared`), `radix-ui` (unified package: `import { Dialog } from 'radix-ui'`),
    `lucide-react` icons, `sonner` toasts, `recharts` charts, `embla-carousel-react` carousels,
    `clsx`/`tailwind-merge` through `cn()`, and zod 4.

## How the web app talks to the API

- The browser calls **same-origin** `/api/v1/*`, which `next.config.ts` rewrites to the NestJS API, so
  cookies are first-party. Use `api<T>(path, { method, body, query, idempotencyKey })` from
  `src/lib/api.ts`. It adds the CSRF header automatically, throws `ApiError` (with `status`, `code`,
  `message`, `fieldErrors()`), and `errorMessage(err)` gives friendly text. File uploads go through
  `uploadFile(path, file)`.
- Server Components get public data from `getPublic<T>(path, { tags, life })` in
  `src/lib/server-api.ts`. It is cached, returns null on 404 (call `notFound()`), and suits SEO pages
  such as home, category, product and brand. Use `getPublicFresh()` for uncached per-request data;
  wrap it in Suspense. `getSession()` reads the cookie, so it is dynamic and must sit in Suspense.
- Client state:
  - `useSession()` and `useOnAuthenticated()` (call after login/register/OTP success; it merges the
    guest cart) and `useLogout()`, all in `src/hooks/use-session.ts`.
  - `useCart()`, `useCartCount()`, `useAddToCart()`, `useUpdateCartLine()` in `src/hooks/use-cart.ts`.
    These cover guests (localStorage, priced through `/cart/preview`) and signed-in users.
  - `useWishlistIds()` and `useToggleWishlist()`.
  - Query keys live in `src/lib/query-keys.ts`.
- The **API contract**: response types in `packages/shared/src/types.ts` (import types from
  `@rshub/shared`); request schemas in `packages/shared/src/validation.ts`; money helpers
  `formatINR(paise)` and `discountPercent`; status labels `STATUS_LABELS` and `TRACKING_STEPS`;
  `INDIAN_STATES`. Endpoint reference: `docs/API_PLAN.md` now, and `docs/api/*.md` as backend
  workstreams finish (those take precedence).
- **Money is integer paise.** Display it only through `formatINR`. Never compute totals on the client
  as the authority; show what the server returns.

## Shared building blocks (read-only, owned by the foundation)

- `src/components/ui/`:
  - `button`: variants primary (orange CTA), secondary (blue), navy, outline, ghost, link, danger and
    subtle, plus `loading` and `asChild`.
  - `input`: `Input`, `Textarea`, `Select`, `Label` and `Field` (label, error and hint, accessible).
  - `card` (`Card`, `CardHeader`, `CardBody`), `badge` (with `statusTone(status)`), `skeleton` (also
    `ProductGridSkeleton` and `TableSkeleton`), `empty-state` (`EmptyState`, `ErrorState`), and `spinner`.
  - `dialog` (`Dialog` and side `Sheet`), `menu` (dropdown), `tabs`, `price`, `rating` (`RatingPill`,
    `Stars`, `StarInput`), `quantity` (`QuantityStepper`), `pagination`, `breadcrumbs` (emits
    BreadcrumbList JSON-LD) and `smart-image` (next/image with fallback).
- `src/components/product/`: `ProductCard` (the one product tile everywhere), `ProductGrid` and `ProductRail`.
- `src/components/brand/logo.tsx`: `Logo` (the `surface` prop adds an "Admin" or "Seller" pill) and `LogoMark`.
- `src/lib/utils.ts`: `cn`, `formatDate`, `formatDateTime`, `siteUrl`, and `safeNext` (use it for every
  `?next=` redirect to prevent open redirects).

If you need a new generic primitive, create it inside **your own** components folder. Never edit
the foundation files above; report the improvement in `crossTeamRequests` instead.

## Design bar ("top international shopping platform", original RSHUB identity)

- Clean white surfaces with generous whitespace, subtle borders (`border-gray-100/200`) and rounded
  `rounded-2xl` cards.
- Royal Blue handles navigation, links and focus; Vibrant Orange is reserved for primary
  commerce CTAs (Add to cart, Buy now, Place order) and deal accents. Dark Navy is used for headers,
  footers and body text.
- Typography: page titles `font-display text-2xl/3xl font-extrabold text-navy-900`, section titles
  `text-xl font-extrabold`, body `text-sm text-gray-600`.
- Every data view has a **loading skeleton**, an **empty state** and an **error state with retry**.
  Never show a blank page.
- **Accessibility:** semantic landmarks (`<main id="main">`, `<nav>`), labelled controls, visible
  focus, `aria-*` on toggles, keyboard operable menus and dialogs (Radix), alt text, and colour contrast
  of at least AA.
- **Responsive and mobile-first:** test layouts at 360 px, 768 px and 1280 px widths mentally; use
  touch-friendly 40 px+ targets.
- Motion stays subtle: hover lift on cards, `animate-fade-in` / `animate-slide-up` on entry,
  respecting reduced motion (already global).
- Use real data only. **No fake buttons:** every control either works against the API or is not
  rendered. Never hardcode products, prices or reviews.

## SEO (storefront)

- Use `generateMetadata` with titles, descriptions, `alternates.canonical`, and Open Graph images
  from product or category data.
- Product pages emit `Product` JSON-LD (offers in INR, availability, aggregateRating);
  `Breadcrumbs` emits BreadcrumbList.
- `src/app/sitemap.ts` (products and categories from `/sitemap/*`) and `src/app/robots.ts` disallow
  `/admin`, `/seller`, `/account`, `/checkout` and `/api`.
- Images go through next/image with `sizes`, and only the first rail or grid row is `priority`.

## Security

- Never put secrets in client code. The only public env is `NEXT_PUBLIC_SITE_URL`; the Razorpay
  key id comes from the API's place-order response.
- Admin and seller layouts must check the session (server `getSession()` inside Suspense, or the
  client `useSession()`) and redirect or deny when access is missing. The API still enforces
  everything, so the UI only hides things.
- Validate forms with the shared zod schemas, show server `fieldErrors()` against fields, and never
  `dangerouslySetInnerHTML` user content. The only exception is JSON-LD, which must be JSON.stringify'd
  with `<` escaped.

## Verification (parallel-safe)

Other engineers are working in this same Next.js app at the same time, so follow these rules:

- **Never run `next build` or `next dev`.** They share `.next/` and would clobber each other. The
  integration step runs the production build.
- Type-check with `cd apps/web && npx next typegen && npx tsc --noEmit 2>&1 | grep -E "<your folders>"`.
  The output must be empty for your files.
- Lint with `cd apps/web && npx eslint <your folders>`.
- Pure logic (formatters, reducers, mappers) may get Vitest tests next to the code as `*.test.ts(x)`;
  run them with `npx vitest run <your folder>`.
