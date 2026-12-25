import { Compass, Home, Search } from 'lucide-react';
import Link from 'next/link';
import { ROUTES } from '../lib/routes';

/** Branded 404 content shared by the root and storefront not-found pages. */
export function NotFoundPanel() {
  return (
    <div className="mx-auto max-w-xl text-center">
      <p className="font-display text-7xl font-extrabold tracking-tight sm:text-8xl">
        <span className="text-brand-600">4</span>
        <span className="text-accent-500">0</span>
        <span className="text-brand-600">4</span>
      </p>
      <h1 className="mt-4 font-display text-2xl font-extrabold text-navy-900 sm:text-3xl">
        We couldn&apos;t find that page
      </h1>
      <p className="mt-2 text-sm text-gray-600">
        The link may be broken, or the product may no longer be available. Try searching, or explore
        our categories.
      </p>
      <form
        action={ROUTES.search}
        method="get"
        role="search"
        className="mx-auto mt-6 flex max-w-md gap-2"
      >
        <label htmlFor="nf-q" className="sr-only">
          Search RSHUB
        </label>
        <input
          id="nf-q"
          name="q"
          type="search"
          required
          placeholder="Search for products, brands and more"
          className="h-11 min-w-0 flex-1 rounded-xl border border-gray-300 bg-white px-4 text-sm text-navy-900 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
        />
        <button
          type="submit"
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"
        >
          <Search className="size-4" aria-hidden /> Search
        </button>
      </form>
      <div className="mt-6 flex flex-wrap justify-center gap-3 text-sm font-semibold">
        <Link
          href="/"
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-gray-300 px-4 text-navy-900 hover:border-brand-600"
        >
          <Home className="size-4" aria-hidden /> Home
        </Link>
        <Link
          href={ROUTES.categories}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-gray-300 px-4 text-navy-900 hover:border-brand-600"
        >
          <Compass className="size-4" aria-hidden /> All categories
        </Link>
      </div>
    </div>
  );
}
