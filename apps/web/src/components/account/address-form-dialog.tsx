'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { addressSchema, INDIAN_STATES, type Address } from '@rshub/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Home, MapPin } from 'lucide-react';
import { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { cn } from '@/lib/utils';
import { tenDigitPhone } from '../auth/otp';
import { fieldErrorsOf, friendlyError } from './errors';

type FormInput = z.input<typeof addressSchema>;

const TYPES = [
  { value: 'HOME', label: 'Home', Icon: Home },
  { value: 'WORK', label: 'Work', Icon: Briefcase },
  { value: 'OTHER', label: 'Other', Icon: MapPin },
] as const;

function toForm(a: Address | null | undefined, defaults?: { name?: string; phone?: string | null }): FormInput {
  return {
    name: a?.name ?? defaults?.name ?? '',
    phone: tenDigitPhone(a?.phone ?? defaults?.phone ?? ''),
    line1: a?.line1 ?? '',
    line2: a?.line2 ?? '',
    landmark: a?.landmark ?? '',
    city: a?.city ?? '',
    state: (a?.state ?? '') as FormInput['state'],
    pincode: a?.pincode ?? '',
    type: a?.type ?? 'HOME',
    isDefault: a?.isDefault ?? false,
  };
}

/** Add / edit a delivery address (POST /me/addresses, PATCH /me/addresses/:id). */
export function AddressFormDialog({
  open,
  onOpenChange,
  address,
  defaults,
  forceDefault,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  address?: Address | null;
  defaults?: { name?: string; phone?: string | null };
  /** first address: always saved as default */
  forceDefault?: boolean;
  onSaved?: (address: Address) => void;
}) {
  const qc = useQueryClient();
  const editing = !!address;
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setValue,
    control,
    formState: { errors },
  } = useForm({ resolver: zodResolver(addressSchema), defaultValues: toForm(address, defaults) });
  const type = useWatch({ control, name: 'type' });

  useEffect(() => {
    if (open) reset(toForm(address, defaults));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the dialog opens for a given address
  }, [open, address?.id]);

  const save = useMutation({
    mutationFn: (body: z.output<typeof addressSchema>) =>
      editing ? api<Address>(`/me/addresses/${address!.id}`, { method: 'PATCH', body }) : api<Address>('/me/addresses', { method: 'POST', body }),
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: qk.addresses });
      toast.success(editing ? 'Address updated' : 'Address saved');
      onSaved?.(saved);
      onOpenChange(false);
    },
    onError: (err) => {
      const f = fieldErrorsOf(err);
      const keys = Object.keys(f);
      for (const k of keys) setError(k as keyof FormInput, { message: f[k] });
      if (!keys.length) toast.error(friendlyError(err));
    },
  });

  const onSubmit = handleSubmit((values) => save.mutate({ ...values, line2: values.line2 || null, landmark: values.landmark || null, isDefault: forceDefault ? true : values.isDefault }));

  const err = (k: keyof FormInput) => errors[k]?.message as string | undefined;
  const a11y = (k: keyof FormInput, id: string) => ({ 'aria-invalid': !!errors[k], 'aria-describedby': errors[k] ? `${id}-error` : undefined });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !save.isPending && onOpenChange(o)}
      title={editing ? 'Edit address' : 'Add a new address'}
      description="We’ll deliver your order to this address."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="address-form" variant="secondary" loading={save.isPending}>
            {editing ? 'Save changes' : 'Save address'}
          </Button>
        </>
      }
    >
      <form id="address-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="addr-name" error={err('name')} required>
          <Input id="addr-name" autoComplete="name" {...a11y('name', 'addr-name')} {...register('name')} />
        </Field>
        <Field label="Mobile number" htmlFor="addr-phone" error={err('phone')} required hint="For delivery updates">
          <div className="flex">
            <span className="inline-flex h-11 items-center rounded-l-xl border border-r-0 border-gray-300 bg-gray-50 px-3 text-sm font-semibold text-navy-800">+91</span>
            <Input id="addr-phone" type="tel" inputMode="numeric" autoComplete="tel-national" className="rounded-l-none" {...a11y('phone', 'addr-phone')} {...register('phone')} />
          </div>
        </Field>
        <Field label="Flat, house no., building, street" htmlFor="addr-line1" error={err('line1')} required className="sm:col-span-2">
          <Input id="addr-line1" autoComplete="address-line1" {...a11y('line1', 'addr-line1')} {...register('line1')} />
        </Field>
        <Field label="Area, sector, village (optional)" htmlFor="addr-line2" error={err('line2')} className="sm:col-span-2">
          <Input id="addr-line2" autoComplete="address-line2" {...a11y('line2', 'addr-line2')} {...register('line2')} />
        </Field>
        <Field label="Landmark (optional)" htmlFor="addr-landmark" error={err('landmark')}>
          <Input id="addr-landmark" placeholder="E.g. near Apollo Hospital" {...a11y('landmark', 'addr-landmark')} {...register('landmark')} />
        </Field>
        <Field label="PIN code" htmlFor="addr-pincode" error={err('pincode')} required>
          <Input id="addr-pincode" inputMode="numeric" autoComplete="postal-code" maxLength={6} {...a11y('pincode', 'addr-pincode')} {...register('pincode')} />
        </Field>
        <Field label="Town / city" htmlFor="addr-city" error={err('city')} required>
          <Input id="addr-city" autoComplete="address-level2" {...a11y('city', 'addr-city')} {...register('city')} />
        </Field>
        <Field label="State" htmlFor="addr-state" error={err('state')} required>
          <Select id="addr-state" autoComplete="address-level1" {...a11y('state', 'addr-state')} {...register('state')}>
            <option value="">Select state</option>
            {INDIAN_STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-sm font-medium text-navy-800">Address type</legend>
          <div className="flex flex-wrap gap-2">
            {TYPES.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={type === value}
                onClick={() => setValue('type', value, { shouldDirty: true })}
                className={cn(
                  'inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors',
                  type === value ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-gray-300 text-navy-800 hover:border-brand-300',
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        {!forceDefault && !address?.isDefault && (
          <label className="flex cursor-pointer items-center gap-3 text-sm text-gray-700 sm:col-span-2">
            <input type="checkbox" className="size-4 rounded border-gray-300 accent-brand-600" {...register('isDefault')} />
            Make this my default address
          </label>
        )}
      </form>
    </Dialog>
  );
}
