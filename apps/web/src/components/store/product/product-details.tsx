import type { ProductDetail } from '@rshub/shared';

/** Plain-text description rendered as paragraphs (seller content is never rendered as HTML). */
export function Description({ text }: { text: string }) {
  const paras = text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (!paras.length) return <p className="text-sm text-gray-500">The seller has not added a description yet.</p>;
  return (
    <div className="max-w-3xl space-y-3 text-sm leading-relaxed text-gray-700">
      {paras.map((p, i) => (
        <p key={i} className="whitespace-pre-line">
          {p}
        </p>
      ))}
    </div>
  );
}

export function Specifications({ product }: { product: ProductDetail }) {
  const groups = product.specifications.filter((g) => g.items.length);
  const legal = [
    { label: 'Country of origin', value: product.countryOfOrigin },
    product.manufacturerDetails ? { label: 'Manufacturer / packer / importer', value: product.manufacturerDetails } : null,
    product.warranty ? { label: 'Warranty', value: product.warranty } : null,
    { label: 'Sold by', value: product.seller.storeName },
    { label: 'Returns', value: product.isReturnable ? `Returnable within ${product.returnWindowDays} days of delivery` : 'This item is not returnable' },
  ].filter((x): x is { label: string; value: string } => !!x && !!x.value);
  const all = [...groups, { group: 'Legal & seller information', items: legal }];
  return (
    <div className="space-y-6">
      {all.map((g) => (
        <section key={g.group} aria-label={g.group}>
          <h3 className="mb-2 text-sm font-bold text-navy-900">{g.group}</h3>
          <div className="overflow-hidden rounded-xl border border-gray-100">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-gray-100">
                {g.items.map((it, i) => (
                  <tr key={`${it.label}-${i}`} className="even:bg-gray-50/60">
                    <th scope="row" className="w-2/5 px-4 py-2.5 text-left align-top font-medium text-gray-500 sm:w-1/3">
                      {it.label}
                    </th>
                    <td className="px-4 py-2.5 whitespace-pre-line text-navy-800">{it.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

export function SectionCard({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-40 rounded-2xl border border-gray-100 bg-white p-5 sm:p-6">
      <h2 id={`${id}-h`} className="mb-4 text-xl font-extrabold text-navy-900">
        {title}
      </h2>
      {children}
    </section>
  );
}
