import type { CategoryNode } from '@rshub/shared';
import { formatINR } from '@rshub/shared';
import { Search, Truck } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { LogoMark } from '@/components/brand/logo';
import { ROUTES } from '../lib/routes';
import { CategoryNav } from './category-nav';
import { AccountMenu, CartButton, WishlistButton } from './header-actions';
import { MobileNav } from './mobile-nav';
import { PincodeChip } from './pincode-chip';
import { SearchBox } from './search-box';

function SearchFallback() {
  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-gray-400"
        aria-hidden
      />
      <div className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50" aria-hidden />
    </div>
  );
}

/** Storefront header: utility strip, logo + search + actions, and the category mega-menu bar. */
export function SiteHeader({
  categories,
  freeShippingThresholdPaise,
}: {
  categories: CategoryNode[];
  freeShippingThresholdPaise: number | null;
}) {
  return (
    <>
      {/* utility strip (scrolls away; the header below stays pinned) */}
      <div className="bg-navy-900 text-xs text-gray-300">
        <div className="container-page flex h-9 items-center justify-between gap-4">
          <p className="flex min-w-0 items-center gap-2 truncate">
            <span className="hidden font-semibold text-white sm:inline">
              Har Zaroorat, Ek Hi Hub!
            </span>
            {freeShippingThresholdPaise !== null && (
              <span className="flex items-center gap-1.5 truncate">
                <span className="hidden text-gray-500 sm:inline" aria-hidden>
                  ·
                </span>
                <Truck className="size-3.5 shrink-0 text-accent-400" aria-hidden />
                {freeShippingThresholdPaise > 0
                  ? `Free delivery on orders above ${formatINR(freeShippingThresholdPaise)}`
                  : 'Free delivery on every order'}
              </span>
            )}
          </p>
          <div className="flex shrink-0 items-center gap-1">
            <PincodeChip className="hidden md:inline-flex" />
            <Link
              href={ROUTES.sell}
              className="hidden rounded-lg px-2 py-1 text-gray-200 hover:bg-white/10 hover:text-white md:inline"
            >
              Sell on RSHUB
            </Link>
            <Link
              href="/help"
              className="rounded-lg px-2 py-1 text-gray-200 hover:bg-white/10 hover:text-white"
            >
              Help
            </Link>
          </div>
        </div>
      </div>

      <header className="sticky top-0 z-40 bg-white/95 shadow-[0_1px_0_rgb(10_22_51/0.06)] backdrop-blur supports-[backdrop-filter]:bg-white/90">
        {/* main row */}
        <div className="container-page flex h-16 items-center gap-2 sm:gap-4 lg:h-[72px]">
          <MobileNav categories={categories} />
          <Link href="/" aria-label="RSHUB home" className="shrink-0 rounded-lg">
            {/* one LogoMark only: its SVG gradient id must not be duplicated inside a hidden copy */}
            <span className="flex items-center gap-2 sm:gap-2.5">
              <LogoMark className="size-8 sm:size-9" />
              <span className="font-display text-xl font-extrabold tracking-tight text-navy-900 sm:text-[1.45rem]">
                RS<span className="text-accent-500">HUB</span>
              </span>
            </span>
          </Link>
          <div className="mx-2 hidden max-w-2xl flex-1 md:block lg:mx-6">
            <Suspense fallback={<SearchFallback />}>
              <SearchBox />
            </Suspense>
          </div>
          <div className="ml-auto flex items-center gap-0.5 sm:gap-1">
            <AccountMenu />
            <WishlistButton />
            <CartButton />
          </div>
        </div>

        {/* mobile search row */}
        <div className="container-page pb-3 md:hidden">
          <Suspense fallback={<SearchFallback />}>
            <SearchBox />
          </Suspense>
        </div>

        <CategoryNav categories={categories} />
      </header>
    </>
  );
}
