import { ShoppingAssistant } from '@/components/ai/shopping-assistant';
import { SiteFooter } from '@/components/store/footer/site-footer';
import { SiteHeader } from '@/components/store/header/site-header';
import { loadCategoryTree, loadPublicSettings } from '@/components/store/lib/server-data';

/**
 * Storefront shell: header (search, PIN code, account, cart, category mega-menu), footer and the
 * RSHUB AI shopping assistant. Pages render their own <main id="main"> inside.
 */
export default async function StoreLayout({ children }: LayoutProps<'/'>) {
  const [categories, settings] = await Promise.all([loadCategoryTree(), loadPublicSettings()]);
  return (
    <>
      <SiteHeader categories={categories} freeShippingThresholdPaise={settings?.freeShippingThresholdPaise ?? null} />
      <div className="flex flex-1 flex-col">{children}</div>
      <SiteFooter settings={settings} />
      <ShoppingAssistant />
    </>
  );
}
