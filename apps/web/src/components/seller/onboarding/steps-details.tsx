'use client';

import { INDIAN_STATES, sellerProfileUpdateSchema, sellerRegisterSchema, stateName, type SessionUser } from '@rshub/shared';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Building2, Info, Landmark, MapPin, Pencil } from 'lucide-react';
import { useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { api, errorMessage } from '@/lib/api';
import { CharCount } from '../kit/char-count';
import { Masked } from '../kit/masked';
import { SectionCard } from '../kit/section-card';
import { isApiError, serverFieldErrors } from '../lib/errors';
import { issuesToFieldErrors } from '../lib/issues';
import { BUSINESS_TYPE_LABELS } from '../lib/labels';
import { gstinMatchesPan } from '../lib/onboarding';
import type { BusinessType, SellerAccount } from '../lib/types';

export interface RegistrationDraft {
  storeName: string;
  legalName: string;
  businessType: BusinessType;
  gstin: string;
  pan: string;
  email: string;
  phone: string;
  description: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
  accountHolder: string;
  accountNumber: string;
  confirmAccountNumber: string;
  ifsc: string;
  bankName: string;
}

export function emptyRegistration(user: SessionUser): RegistrationDraft {
  return {
    storeName: '',
    legalName: '',
    businessType: 'PROPRIETORSHIP',
    gstin: '',
    pan: '',
    email: user.email ?? '',
    phone: user.phone?.replace(/^\+91/, '') ?? '',
    description: '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    pincode: '',
    accountHolder: '',
    accountNumber: '',
    confirmAccountNumber: '',
    ifsc: '',
    bankName: '',
  };
}

type SetDraft = Dispatch<SetStateAction<RegistrationDraft>>;
type Errors = Record<string, string>;

const businessSchema = sellerRegisterSchema.pick({ storeName: true, legalName: true, businessType: true, gstin: true, pan: true, email: true, phone: true, description: true });
const addressSchema = sellerRegisterSchema.shape.pickupAddress;
const bankSchema = sellerRegisterSchema.shape.bank;

function businessPayload(d: RegistrationDraft) {
  return {
    storeName: d.storeName,
    legalName: d.legalName,
    businessType: d.businessType,
    gstin: d.gstin.trim() === '' ? null : d.gstin.trim().toUpperCase(),
    pan: d.pan.trim().toUpperCase(),
    email: d.email,
    phone: d.phone,
    description: d.description.trim() === '' ? undefined : d.description,
  };
}
function addressPayload(d: RegistrationDraft) {
  return { line1: d.line1, line2: d.line2.trim() === '' ? null : d.line2, city: d.city, state: d.state, pincode: d.pincode };
}
function bankPayload(d: RegistrationDraft) {
  return { accountHolder: d.accountHolder, accountNumber: d.accountNumber.trim(), ifsc: d.ifsc.trim().toUpperCase(), bankName: d.bankName };
}
function bankErrors(d: RegistrationDraft): Errors {
  const r = bankSchema.safeParse(bankPayload(d));
  const errors = r.success ? {} : prefix(issuesToFieldErrors(r.error.issues), 'bank');
  if (d.confirmAccountNumber.trim() !== d.accountNumber.trim()) errors['bank.confirmAccountNumber'] = 'Account numbers don’t match';
  return errors;
}
function prefix(e: Errors, p: string): Errors {
  return Object.fromEntries(Object.entries(e).map(([k, v]) => [`${p}.${k}`, v]));
}

function StepFooter({ onBack, children }: { onBack?: () => void; children: ReactNode }) {
  return (
    <div className="mt-6 flex flex-col-reverse gap-3 border-t border-gray-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
      {onBack ? (
        <Button type="button" variant="ghost" onClick={onBack}>
          <ArrowLeft className="size-4" /> Back
        </Button>
      ) : (
        <span />
      )}
      <div className="flex flex-col gap-2 sm:flex-row">{children}</div>
    </div>
  );
}

function ReadOnly({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl bg-gray-50 px-4 py-3">
      <dt className="text-xs font-medium text-gray-500">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold break-words text-navy-900">{children}</dd>
    </div>
  );
}

function LockedNote() {
  return (
    <p className="mb-4 flex items-start gap-2 rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-800">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      Legal and tax details are locked once your store is registered. If something needs correcting, contact seller support from the Help page.
    </p>
  );
}

// ── Step 1 ──────────────────────────────────────────────────────────────────
export function BusinessStep({ draft, setDraft, account, onAccount, onNext }: { draft: RegistrationDraft; setDraft: SetDraft; account: SellerAccount | null; onAccount: (a: SellerAccount) => void; onNext: () => void }) {
  const [errors, setErrors] = useState<Errors>({});
  const [storeName, setStoreName] = useState(account?.storeName ?? '');
  const [description, setDescription] = useState(account?.description ?? '');
  const set = (k: keyof RegistrationDraft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  const save = useMutation({
    mutationFn: (body: object) => api<SellerAccount>('/seller/profile', { method: 'PATCH', body }),
    onSuccess: (a) => {
      onAccount(a);
      toast.success('Store details saved');
      onNext();
    },
    onError: (e) => {
      setErrors(serverFieldErrors(e));
      toast.error(errorMessage(e));
    },
  });

  if (account) {
    return (
      <SectionCard title={<span className="flex items-center gap-2"><Building2 className="size-5 text-brand-600" aria-hidden /> Business details</span>} description="Your store name and description can be changed any time.">
        <LockedNote />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const body = { storeName, description };
            const r = sellerProfileUpdateSchema.safeParse(body);
            if (!r.success) return setErrors(issuesToFieldErrors(r.error.issues));
            setErrors({});
            if (storeName === account.storeName && description === (account.description ?? '')) return onNext();
            save.mutate(r.data);
          }}
          noValidate
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Store name" htmlFor="storeName" error={errors.storeName} hint="Shown to customers on your products and store page" required>
              <Input id="storeName" value={storeName} maxLength={80} onChange={(e) => setStoreName(e.target.value)} aria-invalid={!!errors.storeName} />
            </Field>
            <ReadOnly label="Store link">rshub.in/store/{account.slug}</ReadOnly>
            <Field label="About your store" htmlFor="description" error={errors.description} className="sm:col-span-2">
              <Textarea id="description" rows={4} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} />
              <div className="mt-1 text-right"><CharCount value={description} max={2000} /></div>
            </Field>
          </div>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <ReadOnly label="Legal name">{account.legalName}</ReadOnly>
            <ReadOnly label="Business type">{BUSINESS_TYPE_LABELS[account.businessType]}</ReadOnly>
            <ReadOnly label="GSTIN">{account.gstin ?? 'Not GST registered'}</ReadOnly>
            <ReadOnly label="PAN"><Masked value={account.panMasked} label="PAN" /></ReadOnly>
            <ReadOnly label="Business email">{account.email}</ReadOnly>
            <ReadOnly label="Business phone">{account.phone}</ReadOnly>
          </dl>
          <StepFooter>
            <Button type="submit" variant="secondary" loading={save.isPending}>
              Save & continue <ArrowRight className="size-4" />
            </Button>
          </StepFooter>
        </form>
      </SectionCard>
    );
  }

  const gstMismatch = draft.gstin.length === 15 && draft.pan.length === 10 && !gstinMatchesPan(draft.gstin, draft.pan);
  return (
    <SectionCard title={<span className="flex items-center gap-2"><Building2 className="size-5 text-brand-600" aria-hidden /> Business details</span>} description="Enter the details exactly as they appear on your PAN and GST registration.">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const r = businessSchema.safeParse(businessPayload(draft));
          if (!r.success) return setErrors(issuesToFieldErrors(r.error.issues));
          setErrors({});
          onNext();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Store name" htmlFor="storeName" error={errors.storeName} hint="Customers see this name. 3–80 characters." required>
            <Input id="storeName" value={draft.storeName} maxLength={80} onChange={set('storeName')} aria-invalid={!!errors.storeName} autoComplete="organization" />
          </Field>
          <Field label="Legal business name" htmlFor="legalName" error={errors.legalName} hint="As on your PAN / GST certificate" required>
            <Input id="legalName" value={draft.legalName} maxLength={120} onChange={set('legalName')} aria-invalid={!!errors.legalName} />
          </Field>
          <Field label="Business type" htmlFor="businessType" error={errors.businessType} required>
            <Select id="businessType" value={draft.businessType} onChange={set('businessType')}>
              {Object.entries(BUSINESS_TYPE_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="PAN" htmlFor="pan" error={errors.pan} hint="10 characters, e.g. ABCDE1234F. Stored encrypted." required>
            <Input id="pan" value={draft.pan} maxLength={10} onChange={(e) => setDraft((d) => ({ ...d, pan: e.target.value.toUpperCase() }))} aria-invalid={!!errors.pan} className="font-mono tracking-wider uppercase" autoComplete="off" />
          </Field>
          <Field
            label="GSTIN (optional)"
            htmlFor="gstin"
            error={errors.gstin ?? (gstMismatch ? 'The PAN inside this GSTIN doesn’t match the PAN above' : undefined)}
            hint="15 characters, e.g. 27ABCDE1234F1Z5. Leave blank if you sell only GST-exempt goods."
            className="sm:col-span-2"
          >
            <Input id="gstin" value={draft.gstin} maxLength={15} onChange={(e) => setDraft((d) => ({ ...d, gstin: e.target.value.toUpperCase() }))} aria-invalid={!!errors.gstin || gstMismatch} className="font-mono tracking-wider uppercase" autoComplete="off" />
          </Field>
          <Field label="Business email" htmlFor="email" error={errors.email} required>
            <Input id="email" type="email" value={draft.email} onChange={set('email')} aria-invalid={!!errors.email} autoComplete="email" />
          </Field>
          <Field label="Business mobile" htmlFor="phone" error={errors.phone} hint="10-digit Indian mobile number" required>
            <Input id="phone" type="tel" inputMode="tel" value={draft.phone} maxLength={14} onChange={set('phone')} aria-invalid={!!errors.phone} autoComplete="tel" />
          </Field>
          <Field label="About your store (optional)" htmlFor="description" error={errors.description} className="sm:col-span-2">
            <Textarea id="description" rows={4} value={draft.description} maxLength={2000} onChange={set('description')} placeholder="What do you sell, and what makes your store special?" />
            <div className="mt-1 text-right"><CharCount value={draft.description} max={2000} /></div>
          </Field>
        </div>
        <StepFooter>
          <Button type="submit" variant="secondary">
            Continue <ArrowRight className="size-4" />
          </Button>
        </StepFooter>
      </form>
    </SectionCard>
  );
}

// ── Step 2 ──────────────────────────────────────────────────────────────────
export function AddressStep({ draft, setDraft, account, onBack, onNext }: { draft: RegistrationDraft; setDraft: SetDraft; account: SellerAccount | null; onBack: () => void; onNext: () => void }) {
  const [errors, setErrors] = useState<Errors>({});
  const set = (k: keyof RegistrationDraft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }));
  const title = <span className="flex items-center gap-2"><MapPin className="size-5 text-brand-600" aria-hidden /> Pickup address</span>;

  if (account) {
    const a = account.pickupAddress;
    return (
      <SectionCard title={title} description="Couriers collect your orders from this address.">
        <LockedNote />
        <address className="rounded-xl bg-gray-50 px-4 py-3 text-sm text-navy-900 not-italic">
          {a.line1}
          {a.line2 && <>, {a.line2}</>}
          <br />
          {a.city}, {stateName(a.state)} – {a.pincode}
        </address>
        <StepFooter onBack={onBack}>
          <Button type="button" variant="secondary" onClick={onNext}>
            Continue <ArrowRight className="size-4" />
          </Button>
        </StepFooter>
      </SectionCard>
    );
  }

  return (
    <SectionCard title={title} description="Where should couriers pick up your orders? Use your warehouse or shop address.">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const r = addressSchema.safeParse(addressPayload(draft));
          if (!r.success) return setErrors(prefix(issuesToFieldErrors(r.error.issues), 'pickupAddress'));
          setErrors({});
          onNext();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Address line 1" htmlFor="line1" error={errors['pickupAddress.line1']} hint="Building, street, area" required className="sm:col-span-2">
            <Input id="line1" value={draft.line1} maxLength={200} onChange={set('line1')} aria-invalid={!!errors['pickupAddress.line1']} autoComplete="address-line1" />
          </Field>
          <Field label="Address line 2 (optional)" htmlFor="line2" error={errors['pickupAddress.line2']} className="sm:col-span-2">
            <Input id="line2" value={draft.line2} maxLength={200} onChange={set('line2')} autoComplete="address-line2" />
          </Field>
          <Field label="City" htmlFor="city" error={errors['pickupAddress.city']} required>
            <Input id="city" value={draft.city} maxLength={80} onChange={set('city')} aria-invalid={!!errors['pickupAddress.city']} autoComplete="address-level2" />
          </Field>
          <Field label="State / UT" htmlFor="state" error={errors['pickupAddress.state'] ? 'Select your state' : undefined} required>
            <Select id="state" value={draft.state} onChange={set('state')} aria-invalid={!!errors['pickupAddress.state']}>
              <option value="">Select state</option>
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="PIN code" htmlFor="pincode" error={errors['pickupAddress.pincode']} required>
            <Input id="pincode" inputMode="numeric" value={draft.pincode} maxLength={6} onChange={(e) => setDraft((d) => ({ ...d, pincode: e.target.value.replace(/\D/g, '') }))} aria-invalid={!!errors['pickupAddress.pincode']} autoComplete="postal-code" />
          </Field>
        </div>
        <StepFooter onBack={onBack}>
          <Button type="submit" variant="secondary">
            Continue <ArrowRight className="size-4" />
          </Button>
        </StepFooter>
      </form>
    </SectionCard>
  );
}

// ── Step 3 ──────────────────────────────────────────────────────────────────
export function BankStep({
  draft,
  setDraft,
  account,
  onAccount,
  onBack,
  onNext,
  onEditBusiness,
}: {
  draft: RegistrationDraft;
  setDraft: SetDraft;
  account: SellerAccount | null;
  onAccount: (a: SellerAccount) => void;
  onBack: () => void;
  onNext: () => void;
  onEditBusiness: () => void;
}) {
  const [errors, setErrors] = useState<Errors>({});
  const [editing, setEditing] = useState(!account);
  const set = (k: keyof RegistrationDraft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  const register = useMutation({
    mutationFn: () => api<SellerAccount>('/seller/register', { method: 'POST', body: { ...businessPayload(draft), pickupAddress: addressPayload(draft), bank: bankPayload(draft) } }),
    onSuccess: (a) => {
      onAccount(a);
      setDraft((d) => ({ ...d, accountNumber: '', confirmAccountNumber: '' }));
      toast.success('Store registered! Now upload your KYC documents.');
      onNext();
    },
    onError: (e) => {
      const fe = serverFieldErrors(e);
      setErrors(fe);
      if (isApiError(e, 'GSTIN_TAKEN')) {
        toast.error('This GSTIN is already registered with another seller.');
        onEditBusiness();
      } else if (isApiError(e, 'SELLER_EXISTS')) {
        toast.error('You already have a seller account. Reloading…');
        window.location.reload();
      } else if (Object.keys(fe).some((k) => !k.startsWith('bank'))) {
        toast.error('Please fix the highlighted business or address details.');
        onEditBusiness();
      } else toast.error(errorMessage(e));
    },
  });

  const updateBank = useMutation({
    mutationFn: () => api<SellerAccount>('/seller/bank', { method: 'PATCH', body: bankPayload(draft) }),
    onSuccess: (a) => {
      onAccount(a);
      setEditing(false);
      setDraft((d) => ({ ...d, accountNumber: '', confirmAccountNumber: '' }));
      toast.success('Bank details updated');
    },
    onError: (e) => {
      setErrors(serverFieldErrors(e));
      toast.error(isApiError(e, 'BANK_CHANGE_LOCKED') ? 'Bank details can’t be changed now. Please contact seller support.' : errorMessage(e));
    },
  });

  const title = <span className="flex items-center gap-2"><Landmark className="size-5 text-brand-600" aria-hidden /> Bank details</span>;

  const form = (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const errs = bankErrors(draft);
        setErrors(errs);
        if (Object.keys(errs).length > 0) return;
        if (account) updateBank.mutate();
        else register.mutate();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Account holder name" htmlFor="accountHolder" error={errors['bank.accountHolder']} hint="As printed on your cheque book / passbook" required className="sm:col-span-2">
          <Input id="accountHolder" value={draft.accountHolder} maxLength={80} onChange={set('accountHolder')} aria-invalid={!!errors['bank.accountHolder']} autoComplete="off" />
        </Field>
        <Field label="Account number" htmlFor="accountNumber" error={errors['bank.accountNumber']} hint="9–18 digits. Stored encrypted; shown only masked." required>
          <Input id="accountNumber" inputMode="numeric" value={draft.accountNumber} maxLength={18} onChange={(e) => setDraft((d) => ({ ...d, accountNumber: e.target.value.replace(/\D/g, '') }))} aria-invalid={!!errors['bank.accountNumber']} autoComplete="off" className="font-mono" />
        </Field>
        <Field label="Confirm account number" htmlFor="confirmAccountNumber" error={errors['bank.confirmAccountNumber']} required>
          <Input
            id="confirmAccountNumber"
            inputMode="numeric"
            value={draft.confirmAccountNumber}
            maxLength={18}
            onChange={(e) => setDraft((d) => ({ ...d, confirmAccountNumber: e.target.value.replace(/\D/g, '') }))}
            onPaste={(e) => e.preventDefault()}
            aria-invalid={!!errors['bank.confirmAccountNumber']}
            autoComplete="off"
            className="font-mono"
          />
        </Field>
        <Field label="IFSC" htmlFor="ifsc" error={errors['bank.ifsc']} hint="11 characters, e.g. HDFC0001234" required>
          <Input id="ifsc" value={draft.ifsc} maxLength={11} onChange={(e) => setDraft((d) => ({ ...d, ifsc: e.target.value.toUpperCase() }))} aria-invalid={!!errors['bank.ifsc']} className="font-mono tracking-wider uppercase" autoComplete="off" />
        </Field>
        <Field label="Bank name" htmlFor="bankName" error={errors['bank.bankName']} required>
          <Input id="bankName" value={draft.bankName} maxLength={80} onChange={set('bankName')} aria-invalid={!!errors['bank.bankName']} />
        </Field>
      </div>
      <StepFooter onBack={account ? undefined : onBack}>
        {account && (
          <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant={account ? 'secondary' : 'primary'} loading={register.isPending || updateBank.isPending}>
          {account ? 'Save bank details' : 'Register my store'} {!account && <ArrowRight className="size-4" />}
        </Button>
      </StepFooter>
    </form>
  );

  if (!account) {
    return (
      <SectionCard title={title} description="Payouts for your sales are transferred to this account. It must be in your business or proprietor’s name.">
        {form}
      </SectionCard>
    );
  }

  return (
    <SectionCard title={title} description="Payouts are transferred to this account.">
      {editing ? (
        form
      ) : (
        <>
          <dl className="grid gap-3 sm:grid-cols-2">
            <ReadOnly label="Account holder">{account.bank.accountHolder}</ReadOnly>
            <ReadOnly label="Account number"><Masked value={account.bank.accountNumberMasked} label="Account number" /></ReadOnly>
            <ReadOnly label="IFSC">{account.bank.ifsc}</ReadOnly>
            <ReadOnly label="Bank">{account.bank.bankName}</ReadOnly>
          </dl>
          <StepFooter onBack={onBack}>
            <Button type="button" variant="outline" onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Update bank details
            </Button>
            <Button type="button" variant="secondary" onClick={onNext}>
              Continue <ArrowRight className="size-4" />
            </Button>
          </StepFooter>
        </>
      )}
    </SectionCard>
  );
}
