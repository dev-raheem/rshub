import { cn } from '@/lib/utils';
import { diffJson, previewValue } from '../lib/diff';

/** Field-level before/after diff (audit logs). Falls back to raw JSON blocks for non-object values. */
export function JsonDiff({ before, after, className }: { before: unknown; after: unknown; className?: string }) {
  const entries = diffJson(before, after);
  if (before == null && after == null) return <p className="text-sm text-gray-500">No snapshot was recorded for this action.</p>;
  if (entries.length === 0) return <p className="text-sm text-gray-500">No field changes.</p>;
  return (
    <div className={cn('overflow-x-auto rounded-xl border border-gray-200', className)}>
      <table className="w-full min-w-[520px] text-left text-xs">
        <thead className="bg-gray-50 text-gray-500">
          <tr>
            <th scope="col" className="px-3 py-2 font-semibold">Field</th>
            <th scope="col" className="px-3 py-2 font-semibold">Before</th>
            <th scope="col" className="px-3 py-2 font-semibold">After</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 font-mono">
          {entries.map((e) => (
            <tr key={e.path || '(value)'}>
              <td className="px-3 py-2 align-top font-sans font-semibold text-navy-800">{e.path || '(value)'}</td>
              <td className={cn('px-3 py-2 align-top break-all', e.kind !== 'added' && 'bg-danger-50/50 text-danger-500')}>{e.kind === 'added' ? '—' : previewValue(e.before, 300)}</td>
              <td className={cn('px-3 py-2 align-top break-all', e.kind !== 'removed' && 'bg-success-50/60 text-success-500')}>{e.kind === 'removed' ? '—' : previewValue(e.after, 300)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Pretty JSON block. */
export function JsonBlock({ value }: { value: unknown }) {
  let text: string;
  try {
    text = JSON.stringify(value, null, 2);
  } catch {
    text = String(value);
  }
  return <pre className="max-h-80 overflow-auto rounded-xl bg-navy-950 p-3 font-mono text-xs leading-relaxed text-gray-100">{text}</pre>;
}
