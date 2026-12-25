'use client';

import type { Address } from '@rshub/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { useAccountUser } from './account-shell';
import { AddressBlock } from './address-card';
import { AddressFormDialog } from './address-form-dialog';
import { friendlyError } from './errors';
import { ConfirmDialog } from './kit/confirm-dialog';
import { PageHeader } from './kit/page-header';

export function AddressesView() {
  const user = useAccountUser();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: qk.addresses, queryFn: () => api<Address[]>('/me/addresses') });
  const [editing, setEditing] = useState<{ open: boolean; address: Address | null }>({ open: false, address: null });
  const [deleting, setDeleting] = useState<Address | null>(null);

  const setDefault = useMutation({
    mutationFn: (id: string) => api<Address>(`/me/addresses/${id}/default`, { method: 'POST' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.addresses });
      toast.success('Default address updated');
    },
    onError: (err) => toast.error(friendlyError(err)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/me/addresses/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.addresses });
      toast.success('Address deleted');
      setDeleting(null);
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const list = q.data ?? [];
  const add = () => setEditing({ open: true, address: null });

  return (
    <div>
      <PageHeader
        title="Addresses"
        description="Save delivery addresses for faster checkout."
        action={
          list.length > 0 && (
            <Button variant="secondary" onClick={add}>
              <Plus className="size-4" aria-hidden /> Add address
            </Button>
          )
        }
      />
      {q.isPending ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-44 rounded-2xl" />
        </div>
      ) : q.isError ? (
        <ErrorState title="We couldn’t load your addresses" description={friendlyError(q.error)} onRetry={() => void q.refetch()} />
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon={<MapPin />}
            title="No saved addresses"
            description="Add your home or work address so checkout takes seconds."
            action={
              <Button variant="secondary" onClick={add}>
                <Plus className="size-4" aria-hidden /> Add address
              </Button>
            }
          />
        </Card>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {[...list]
            .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
            .map((a) => (
              <li key={a.id}>
                <Card className="flex h-full flex-col p-5">
                  <AddressBlock address={a} type isDefault={a.isDefault} />
                  <div className="mt-auto flex flex-wrap gap-2 border-t border-gray-100 pt-3 [&]:mt-4">
                    <Button size="sm" variant="ghost" onClick={() => setEditing({ open: true, address: a })}>
                      <Pencil className="size-4" aria-hidden /> Edit
                    </Button>
                    {!a.isDefault && (
                      <Button size="sm" variant="ghost" loading={setDefault.isPending && setDefault.variables === a.id} disabled={setDefault.isPending} onClick={() => setDefault.mutate(a.id)}>
                        <Star className="size-4" aria-hidden /> Set as default
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" className="ml-auto text-danger-500 hover:bg-danger-50" onClick={() => setDeleting(a)}>
                      <Trash2 className="size-4" aria-hidden /> Delete
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
        </ul>
      )}

      <AddressFormDialog
        open={editing.open}
        onOpenChange={(open) => setEditing((s) => ({ ...s, open }))}
        address={editing.address}
        defaults={{ name: user.name, phone: user.phone }}
        forceDefault={list.length === 0}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this address?"
        description={deleting ? `${deleting.name}, ${deleting.line1}, ${deleting.city}` : undefined}
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      >
        <p className="text-sm text-gray-600">Past orders keep their delivery address. This only removes it from your saved list.</p>
      </ConfirmDialog>
    </div>
  );
}
