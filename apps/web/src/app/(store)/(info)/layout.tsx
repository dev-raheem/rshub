import { InfoNav } from '@/components/store/info/info-nav';

/** Help and policy pages: a quiet two-column reading layout with section navigation. */
export default function InfoLayout({ children }: LayoutProps<'/'>) {
  return (
    <main id="main" className="container-page py-5 sm:py-8">
      <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10">
        <aside className="no-scrollbar relative -mx-4 mb-5 overflow-x-auto border-b border-gray-100 px-4 pb-2 lg:sticky lg:top-36 lg:mx-0 lg:mb-0 lg:self-start lg:overflow-visible lg:border-0 lg:px-0 lg:pb-0">
          <InfoNav />
        </aside>
        <article className="min-w-0 rounded-3xl border border-gray-100 bg-white p-5 sm:p-8 lg:p-10">
          {children}
        </article>
      </div>
    </main>
  );
}
