import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { siteUrl } from '@/lib/utils';

/** Visible breadcrumbs + BreadcrumbList JSON-LD. */
export function Breadcrumbs({ items }: { items: { name: string; href?: string }[] }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, ...(it.href ? { item: siteUrl(it.href) } : {}) })),
  };
  return (
    <nav aria-label="Breadcrumb" className="text-sm">
      <ol className="flex flex-wrap items-center gap-1 text-gray-500">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="size-3.5 text-gray-400" aria-hidden />}
            {it.href && i < items.length - 1 ? (
              <Link href={it.href} className="hover:text-brand-600">
                {it.name}
              </Link>
            ) : (
              <span className="font-medium text-navy-800" aria-current={i === items.length - 1 ? 'page' : undefined}>
                {it.name}
              </span>
            )}
          </li>
        ))}
      </ol>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </nav>
  );
}
