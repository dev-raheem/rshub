'use client';

import { ArrowDown, ArrowUp, ArrowUpDown, Inbox, MoreHorizontal } from 'lucide-react';
import Link from 'next/link';
import { useMemo, type ReactNode } from 'react';
import { ErrorState, EmptyState } from '@/components/ui/empty-state';
import { Menu, MenuItem } from '@/components/ui/menu';
import { Pagination } from '@/components/ui/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useUrlState } from '../hooks/use-url-state';
import { formatNumber } from '../lib/format';
import { sortRows } from '../lib/list';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** enables a sortable header (sorts the loaded page; state lives in ?sort=key:dir) */
  sortValue?: (row: T) => string | number | null | undefined;
  align?: 'left' | 'right' | 'center';
  className?: string;
  /** hide in the mobile card view */
  hideOnMobile?: boolean;
  /** shown as the mobile card title */
  primary?: boolean;
}

export interface RowAction {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  hidden?: boolean;
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  loading,
  error,
  onRetry,
  empty,
  page,
  totalPages,
  total,
  onPage,
  rowActions,
  rowHref,
  selection,
  bulkBar,
  caption,
  dense,
}: {
  rows: T[] | undefined;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  empty?: { title: string; description?: ReactNode; icon?: ReactNode; action?: ReactNode };
  page?: number;
  totalPages?: number;
  total?: number;
  onPage?: (page: number) => void;
  rowActions?: (row: T) => RowAction[];
  rowHref?: (row: T) => string;
  selection?: { selected: Set<string>; onChange: (next: Set<string>) => void; selectable?: (row: T) => boolean };
  bulkBar?: ReactNode;
  caption: string;
  dense?: boolean;
}) {
  const { get, set } = useUrlState();
  const [sortKey, sortDir] = (get('sort') || ':').split(':') as [string, string];
  const sortCol = columns.find((c) => c.key === sortKey && c.sortValue);
  const sorted = useMemo(() => {
    if (!rows || !sortCol?.sortValue) return rows ?? [];
    return sortRows(rows, sortCol.sortValue, sortDir === 'desc' ? 'desc' : 'asc');
  }, [rows, sortCol, sortDir]);

  const toggleSort = (key: string) => {
    const dir = sortKey === key && sortDir === 'asc' ? 'desc' : sortKey === key && sortDir === 'desc' ? null : 'asc';
    set({ sort: dir ? `${key}:${dir}` : null }, { resetPage: false });
  };

  const selectableRows = selection ? sorted.filter((r) => selection.selectable?.(r) ?? true) : [];
  const allSelected = !!selection && selectableRows.length > 0 && selectableRows.every((r) => selection.selected.has(rowKey(r)));
  const toggleAll = () => {
    if (!selection) return;
    const next = new Set(selection.selected);
    if (allSelected) selectableRows.forEach((r) => next.delete(rowKey(r)));
    else selectableRows.forEach((r) => next.add(rowKey(r)));
    selection.onChange(next);
  };
  const toggleOne = (id: string) => {
    if (!selection) return;
    const next = new Set(selection.selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    selection.onChange(next);
  };

  const pad = dense ? 'px-3 py-2' : 'px-4 py-3';
  const align = (c: Column<T>) => (c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left');

  if (error && !rows) {
    return (
      <div className="rounded-2xl border border-gray-200/80 bg-white p-4 shadow-card">
        <ErrorState title="Couldn’t load this list" description={errorMessage(error)} onRetry={onRetry} />
      </div>
    );
  }

  const actionsFor = (row: T) => (rowActions ? rowActions(row).filter((a) => !a.hidden) : []);
  const renderActions = (row: T) => {
    const actions = actionsFor(row);
    if (!actions.length) return null;
    return (
      <Menu
        trigger={
          <button type="button" className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-navy-900" aria-label="Row actions">
            <MoreHorizontal className="size-4" />
          </button>
        }
      >
        {actions.map((a) => (
          <MenuItem key={a.label} onSelect={a.onSelect} danger={a.danger}>
            {a.icon}
            {a.label}
          </MenuItem>
        ))}
      </Menu>
    );
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-card">
      {selection && selection.selected.size > 0 && bulkBar && (
        <div className="flex flex-wrap items-center gap-3 border-b border-brand-100 bg-brand-50/70 px-4 py-2.5 text-sm">
          <span className="font-semibold text-brand-700">{selection.selected.size} selected</span>
          {bulkBar}
          <button type="button" className="ml-auto text-xs font-semibold text-gray-500 hover:text-navy-900" onClick={() => selection.onChange(new Set())}>
            Clear selection
          </button>
        </div>
      )}

      {/* desktop table */}
      <div className="hidden max-h-[70vh] overflow-auto md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 z-10 bg-gray-50/95 backdrop-blur">
            <tr className="border-b border-gray-200 text-xs font-semibold tracking-wide text-gray-500 uppercase">
              {selection && (
                <th scope="col" className={cn(pad, 'w-10')}>
                  <input type="checkbox" className="size-4 accent-brand-600" checked={allSelected} onChange={toggleAll} aria-label="Select all rows on this page" />
                </th>
              )}
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn(pad, 'font-semibold whitespace-nowrap', align(c), c.className)}
                  aria-sort={sortCol?.key === c.key ? (sortDir === 'desc' ? 'descending' : 'ascending') : undefined}
                >
                  {c.sortValue ? (
                    <button type="button" onClick={() => toggleSort(c.key)} className="inline-flex items-center gap-1 uppercase hover:text-navy-900">
                      {c.header}
                      {sortCol?.key === c.key ? (
                        sortDir === 'desc' ? (
                          <ArrowDown className="size-3.5" aria-hidden />
                        ) : (
                          <ArrowUp className="size-3.5" aria-hidden />
                        )
                      ) : (
                        <ArrowUpDown className="size-3.5 opacity-40" aria-hidden />
                      )}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
              {rowActions && (
                <th scope="col" className={cn(pad, 'w-12')}>
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading && !rows
              ? Array.from({ length: 8 }, (_, r) => (
                  <tr key={r}>
                    {selection && <td className={pad} />}
                    {columns.map((c) => (
                      <td key={c.key} className={pad}>
                        <Skeleton className="h-5 w-full max-w-40" />
                      </td>
                    ))}
                    {rowActions && <td className={pad} />}
                  </tr>
                ))
              : sorted.map((row) => {
                  const id = rowKey(row);
                  const href = rowHref?.(row);
                  return (
                    <tr key={id} className={cn('transition-colors hover:bg-gray-50/80', selection?.selected.has(id) && 'bg-brand-50/40')}>
                      {selection && (
                        <td className={pad}>
                          {(selection.selectable?.(row) ?? true) && (
                            <input type="checkbox" className="size-4 accent-brand-600" checked={selection.selected.has(id)} onChange={() => toggleOne(id)} aria-label="Select row" />
                          )}
                        </td>
                      )}
                      {columns.map((c, ci) => (
                        <td key={c.key} className={cn(pad, 'align-middle', align(c), c.className)}>
                          {href && ci === 0 ? (
                            <Link href={href} className="block hover:text-brand-700">
                              {c.cell(row)}
                            </Link>
                          ) : (
                            c.cell(row)
                          )}
                        </td>
                      ))}
                      {rowActions && (
                        <td className={cn(pad, 'text-right')}>
                          {renderActions(row)}
                        </td>
                      )}
                    </tr>
                  );
                })}
          </tbody>
        </table>
      </div>

      {/* mobile cards */}
      <ul className="divide-y divide-gray-100 md:hidden">
        {loading && !rows
          ? Array.from({ length: 5 }, (_, i) => (
              <li key={i} className="space-y-2 p-4">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
              </li>
            ))
          : sorted.map((row) => {
              const id = rowKey(row);
              const href = rowHref?.(row);
              const primary = columns.find((c) => c.primary) ?? columns[0]!;
              const rest = columns.filter((c) => c !== primary && !c.hideOnMobile);
              return (
                <li key={id} className="p-4">
                  <div className="flex items-start gap-3">
                    {selection && (selection.selectable?.(row) ?? true) && (
                      <input type="checkbox" className="mt-1 size-4 accent-brand-600" checked={selection.selected.has(id)} onChange={() => toggleOne(id)} aria-label="Select row" />
                    )}
                    <div className="min-w-0 flex-1">
                      {href ? (
                        <Link href={href} className="block font-semibold text-navy-900">
                          {primary.cell(row)}
                        </Link>
                      ) : (
                        <div className="font-semibold text-navy-900">{primary.cell(row)}</div>
                      )}
                      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                        {rest.map((c) => (
                          <div key={c.key} className="min-w-0">
                            <dt className="text-gray-500">{c.header}</dt>
                            <dd className="mt-0.5 text-navy-900">{c.cell(row)}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                    {rowActions && renderActions(row)}
                  </div>
                </li>
              );
            })}
      </ul>

      {!loading && rows && rows.length === 0 && (
        <EmptyState icon={empty?.icon ?? <Inbox />} title={empty?.title ?? 'Nothing here yet'} description={empty?.description} action={empty?.action} />
      )}
      {error && rows ? <p className="border-t border-gray-100 px-4 py-2 text-xs text-danger-500">Refresh failed: {errorMessage(error)}</p> : null}

      {(totalPages ?? 1) > 1 || total != null ? (
        <div className="flex flex-col items-center justify-between gap-2 border-t border-gray-100 px-4 py-3 sm:flex-row">
          <p className="text-xs text-gray-500">{total != null ? `${formatNumber(total)} result${total === 1 ? '' : 's'}` : ''}</p>
          {page && totalPages && onPage ? <Pagination page={page} totalPages={totalPages} onPage={onPage} /> : null}
        </div>
      ) : null}
    </div>
  );
}
