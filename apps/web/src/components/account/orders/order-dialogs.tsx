'use client';

import { RETURN_REASON_LABELS, RETURN_REASONS, type OrderDetail, type OrderItemView, type ReturnReason, type ReturnRequestView } from '@rshub/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { QuantityStepper } from '@/components/ui/quantity';
import { StarInput } from '@/components/ui/rating';
import { SmartImage } from '@/components/ui/smart-image';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { fieldErrorsOf, friendlyError } from '../errors';
import { ImagePicker } from '../kit/image-picker';

function ItemThumb({ item }: { item: Pick<OrderItemView, 'imageUrl' | 'title' | 'variantTitle' | 'quantity'> }) {
  return (
    <div className="flex items-center gap-3">
      <span className="relative size-12 shrink-0 overflow-hidden rounded-lg border border-gray-100 bg-gray-50">
        <SmartImage src={item.imageUrl} alt="" fill sizes="48px" className="object-contain p-0.5" />
      </span>
      <span className="min-w-0 text-sm">
        <span className="line-clamp-1 font-medium text-navy-900">{item.title}</span>
        <span className="block text-xs text-gray-500">{[item.variantTitle, `Qty ${item.quantity}`].filter(Boolean).join(' · ')}</span>
      </span>
    </div>
  );
}

const CANCEL_REASONS = [
  'Ordered by mistake',
  'Found a better price elsewhere',
  'Delivery is taking too long',
  'Want to change the address or payment method',
  'Want to change size, colour or quantity',
  'Other',
];

/** POST /orders/:id/cancel { reason, itemIds? } — select items (all cancellable by default). */
export function CancelOrderDialog({ order, open, onOpenChange, initialItemId }: { order: OrderDetail; open: boolean; onOpenChange: (o: boolean) => void; initialItemId?: string | null }) {
  const qc = useQueryClient();
  const cancellable = order.items.filter((i) => i.canCancel);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initialItemId ? [initialItemId] : cancellable.map((i) => i.id)));
  const [reason, setReason] = useState('');
  const [other, setOther] = useState('');
  const [error, setError] = useState<string | null>(null);
  const finalReason = reason === 'Other' ? other.trim() : reason;

  const cancel = useMutation({
    mutationFn: () => {
      const all = selected.size === cancellable.length;
      return api<OrderDetail>(`/orders/${order.id}/cancel`, { method: 'POST', body: { reason: finalReason, ...(all ? {} : { itemIds: [...selected] }) } });
    },
    onSuccess: (updated) => {
      if (updated && typeof updated === 'object' && 'id' in updated) qc.setQueryData(qk.order(order.id), updated);
      void qc.invalidateQueries({ queryKey: ['orders'] });
      toast.success(
        order.paymentMethod === 'RAZORPAY' && order.paymentStatus === 'CAPTURED'
          ? 'Cancelled. Your refund has been initiated to the original payment method.'
          : 'Your cancellation is confirmed.',
      );
      onOpenChange(false);
    },
    onError: (err) => setError(fieldErrorsOf(err).reason ?? friendlyError(err)),
  });

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !cancel.isPending && onOpenChange(o)}
      title="Cancel items"
      description={`Order ${order.orderNumber}`}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={cancel.isPending}>
            Keep order
          </Button>
          <Button
            variant="danger"
            loading={cancel.isPending}
            disabled={selected.size === 0 || finalReason.length < 3}
            onClick={() => {
              setError(null);
              cancel.mutate();
            }}
          >
            Cancel {selected.size === cancellable.length ? 'order' : selected.size === 1 ? '1 item' : `${selected.size} items`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {cancellable.length > 1 && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-navy-800">Which items do you want to cancel?</legend>
            <ul className="space-y-2">
              {cancellable.map((i) => (
                <li key={i.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-gray-200 p-2.5 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50/40">
                    <input type="checkbox" className="size-4 accent-brand-600" checked={selected.has(i.id)} onChange={() => toggle(i.id)} />
                    <ItemThumb item={i} />
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        {cancellable.length === 1 && <ItemThumb item={cancellable[0]!} />}
        <Field label="Reason for cancellation" htmlFor="cancel-reason" required>
          <Select id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Select a reason</option>
            {CANCEL_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </Select>
        </Field>
        {reason === 'Other' && (
          <Field label="Tell us more" htmlFor="cancel-other" hint="At least 3 characters">
            <Textarea id="cancel-other" value={other} maxLength={300} onChange={(e) => setOther(e.target.value)} />
          </Field>
        )}
        {order.paymentMethod === 'RAZORPAY' && order.paymentStatus === 'CAPTURED' && (
          <p className="rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-600">
            Refunds for prepaid items go back to the original payment method, usually within 5–7 business days.
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm font-medium text-danger-500">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/** POST /returns { orderItemId, reason, comment, quantity, images } */
export function ReturnItemDialog({ order, item, open, onOpenChange }: { order: OrderDetail; item: OrderItemView; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState<ReturnReason | ''>('');
  const [comment, setComment] = useState('');
  const [quantity, setQuantity] = useState(item.quantity);
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const needsPhotos = reason === 'DAMAGED' || reason === 'DEFECTIVE' || reason === 'WRONG_ITEM';

  const submit = useMutation({
    mutationFn: () =>
      api<ReturnRequestView>('/returns', {
        method: 'POST',
        body: { orderItemId: item.id, reason, ...(comment.trim() ? { comment: comment.trim() } : {}), quantity, images },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.order(order.id) });
      void qc.invalidateQueries({ queryKey: ['orders'] });
      void qc.invalidateQueries({ queryKey: ['returns'] });
      toast.success('Return requested. We’ll update you once the seller reviews it.');
      onOpenChange(false);
    },
    onError: (err) => {
      const f = fieldErrorsOf(err);
      setErrors(Object.keys(f).length ? f : { form: friendlyError(err) });
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !submit.isPending && onOpenChange(o)}
      title="Return item"
      description="Tell us what went wrong and we’ll arrange a pickup once approved."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={submit.isPending}>
            Cancel
          </Button>
          <Button
            variant="secondary"
            loading={submit.isPending}
            disabled={!reason || uploading}
            onClick={() => {
              setErrors({});
              submit.mutate();
            }}
          >
            Request return
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <ItemThumb item={item} />
        <Field label="Reason for return" htmlFor="return-reason" error={errors.reason} required>
          <Select id="return-reason" value={reason} onChange={(e) => setReason(e.target.value as ReturnReason)}>
            <option value="">Select a reason</option>
            {RETURN_REASONS.map((r) => (
              <option key={r} value={r}>
                {RETURN_REASON_LABELS[r]}
              </option>
            ))}
          </Select>
        </Field>
        {item.quantity > 1 && (
          <Field label="Quantity to return" error={errors.quantity}>
            <QuantityStepper value={quantity} onChange={setQuantity} min={1} max={item.quantity} />
          </Field>
        )}
        <Field label="Comments (optional)" htmlFor="return-comment" error={errors.comment} hint="Anything that helps the seller understand the issue">
          <Textarea id="return-comment" value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} />
        </Field>
        <div>
          <p className="mb-1.5 text-sm font-medium text-navy-800">Photos {needsPhotos ? '(recommended)' : '(optional)'}</p>
          <ImagePicker purpose="return" value={images} onChange={setImages} onBusyChange={setUploading} />
          {errors.images && <p className="mt-1 text-xs font-medium text-danger-500">{errors.images}</p>}
        </div>
        {errors.form && (
          <p role="alert" className="text-sm font-medium text-danger-500">
            {errors.form}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/** POST /products/:productId/reviews { rating, title, body, images } */
export function ReviewDialog({ order, item, open, onOpenChange }: { order: OrderDetail; item: OrderItemView; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = useMutation({
    mutationFn: () =>
      api(`/products/${encodeURIComponent(item.productId)}/reviews`, {
        method: 'POST',
        body: { rating, ...(title.trim() ? { title: title.trim() } : {}), ...(body.trim() ? { body: body.trim() } : {}), images },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.order(order.id) });
      void qc.invalidateQueries({ queryKey: ['reviews'] });
      toast.success('Thanks! Your review will appear once it’s approved.');
      onOpenChange(false);
    },
    onError: (err) => {
      const f = fieldErrorsOf(err);
      setErrors(Object.keys(f).length ? f : { form: friendlyError(err) });
    },
  });

  const labels = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !submit.isPending && onOpenChange(o)}
      title="Rate & review"
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={submit.isPending}>
            Cancel
          </Button>
          <Button
            variant="secondary"
            loading={submit.isPending}
            disabled={rating < 1 || uploading}
            onClick={() => {
              setErrors({});
              submit.mutate();
            }}
          >
            Submit review
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <ItemThumb item={item} />
        <div>
          <p className="mb-1.5 text-sm font-medium text-navy-800">
            Your rating<span className="ml-0.5 text-danger-500">*</span>
          </p>
          <div className="flex items-center gap-3">
            <StarInput value={rating} onChange={setRating} />
            <span className="text-sm font-semibold text-gray-600" aria-live="polite">
              {labels[rating]}
            </span>
          </div>
          {errors.rating && <p className="mt-1 text-xs font-medium text-danger-500">{errors.rating}</p>}
        </div>
        <Field label="Title (optional)" htmlFor="review-title" error={errors.title}>
          <Input id="review-title" value={title} maxLength={120} placeholder="Sum it up in a few words" onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Review (optional)" htmlFor="review-body" error={errors.body} hint="What did you like or dislike? How did you use it?">
          <Textarea id="review-body" value={body} maxLength={4000} rows={5} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <div>
          <p className="mb-1.5 text-sm font-medium text-navy-800">Photos (optional)</p>
          <ImagePicker purpose="review" value={images} onChange={setImages} onBusyChange={setUploading} />
        </div>
        {errors.form && (
          <p role="alert" className="text-sm font-medium text-danger-500">
            {errors.form}
          </p>
        )}
      </div>
    </Dialog>
  );
}
