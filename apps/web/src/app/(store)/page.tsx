import type { HomePage } from '@rshub/shared';
import { Search, Sparkles, Store } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { RefreshButton } from '@/components/store/common/refresh-button';
import { CategoryTiles } from '@/components/store/home/category-tiles';
import { HomeSectionView } from '@/components/store/home/home-sections';
import { RecentlyViewedRail, RecommendedRail } from '@/components/store/home/personal-rails';
import { TrustBar } from '@/components/store/home/trust-bar';
import { load, loadCategoryTree, loadPublicSettings } from '@/components/store/lib/server-data';
import { ROUTES } from '@/components/store/lib/routes';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

/** Shown when the CMS has no live sections yet (or /home failed): a branded welcome, never a blank page. */
function WelcomePanel({ failed }: { failed: boolean }) {
  return (
    <section className="relative overflow-hidden rounded-3xl bg-navy-900 px-6 py-10 text-white sm:px-12 sm:py-14">
      <div className="absolute -top-24 -right-24 size-80 rounded-full bg-brand-600/40 blur-3xl" aria-hidden />
      <div className="absolute -bottom-32 left-1/3 size-80 rounded-full bg-accent-500/25 blur-3xl" aria-hidden />
      <div className="relative max-w-2xl">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-accent-300">
          <Sparkles className="size-3.5" aria-hidden /> Har Zaroorat, Ek Hi Hub!
        </p>
        <h2 className="mt-4 font-display text-3xl leading-tight font-extrabold sm:text-5xl">Everything you need, from sellers you can trust.</h2>
        <p className="mt-3 text-base text-gray-300 sm:text-lg">
          {failed
            ? "We couldn't load today's offers just now. You can still search and browse every category."
            : 'Mobiles, fashion, home, beauty, groceries and more, with fast delivery and Cash on Delivery across India.'}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href={ROUTES.categories} className="inline-flex h-12 items-center gap-2 rounded-xl bg-accent-500 px-5 font-semibold text-white hover:bg-accent-600">
            <Search className="size-4" aria-hidden /> Browse categories
          </Link>
          <Link href={ROUTES.sell} className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/20 px-5 font-semibold text-white hover:bg-white/10">
            <Store className="size-4" aria-hidden /> Sell on RSHUB
          </Link>
          {failed && <RefreshButton />}
        </div>
      </div>
    </section>
  );
}

export default async function HomePageRoute() {
  const [home, categories, settings] = await Promise.all([load<HomePage>('/home', { tags: ['home'] }), loadCategoryTree(), loadPublicSettings()]);
  const sections = home.data?.sections ?? [];
  const hasHero = sections.some((s) => s.type === 'HERO_BANNERS' && (s.banners?.length ?? 0) > 0);
  const hasCategories = sections.some((s) => s.type === 'FEATURED_CATEGORIES');
  const hasRecommended = sections.some((s) => s.type === 'RECOMMENDED');
  const hasRecent = sections.some((s) => s.type === 'RECENTLY_VIEWED');

  return (
    <main id="main" className="container-page space-y-8 py-4 sm:space-y-10 sm:py-6">
      <h1 className="sr-only">RSHUB – online shopping for everything you need</h1>
      {!hasHero && <WelcomePanel failed={!home.ok} />}
      {sections.map((s, i) => (
        <div key={s.id} className={i === 0 ? undefined : 'animate-fade-in'}>
          <HomeSectionView section={s} fallbackCategories={categories} />
          {s.type === 'HERO_BANNERS' && (
            <div className="mt-6 sm:mt-8">
              <TrustBar settings={settings} />
            </div>
          )}
        </div>
      ))}
      {!hasHero && <TrustBar settings={settings} />}
      {!hasCategories && categories.length > 0 && (
        <CategoryTiles
          title="Shop by category"
          categories={categories.map(({ id, name, slug, imageUrl }) => ({ id, name, slug, imageUrl }))}
          viewAllHref={ROUTES.categories}
        />
      )}
      {!hasRecommended && <RecommendedRail title="Recommended for you" />}
      {!hasRecent && <RecentlyViewedRail title="Recently viewed" />}
    </main>
  );
}
