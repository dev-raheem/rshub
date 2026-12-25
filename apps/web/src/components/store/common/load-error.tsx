import { RefreshButton } from './refresh-button';

/** Server-rendered error panel with a retry that re-renders the route. */
export function LoadError({
  title,
  description = 'Please check your connection and try again.',
}: {
  title: string;
  description?: string;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center rounded-2xl border border-danger-50 bg-danger-50/40 px-6 py-14 text-center"
    >
      <p className="text-lg font-bold text-navy-900">{title}</p>
      <p className="mt-1 text-sm text-gray-600">{description}</p>
      <div className="mt-4">
        <RefreshButton />
      </div>
    </div>
  );
}
