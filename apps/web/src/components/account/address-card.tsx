import { stateName, type Address } from '@rshub/shared';
import { displayPhone } from '../auth/otp';
import { Badge } from '@/components/ui/badge';

const TYPE_LABEL = { HOME: 'Home', WORK: 'Work', OTHER: 'Other' } as const;

/** "Near …" unless the customer already wrote it ("Near Palava Circle", "near the temple"). */
function landmarkLine(landmark: string): string {
  const l = landmark.trim();
  return /^near\b/i.test(l) ? l : `Near ${l}`;
}

export function formatAddressLines(a: Pick<Address, 'line1' | 'line2' | 'landmark' | 'city' | 'state' | 'pincode'>): string[] {
  return [
    [a.line1, a.line2].filter(Boolean).join(', '),
    a.landmark ? landmarkLine(a.landmark) : '',
    `${a.city}, ${stateName(a.state)} ${a.pincode}`,
  ].filter(Boolean);
}

/** Read-only address block (checkout cards, order detail, account list). */
export function AddressBlock({ address, type, isDefault }: { address: Omit<Address, 'id' | 'isDefault' | 'type'> & { type?: Address['type'] }; type?: boolean; isDefault?: boolean }) {
  return (
    <div className="min-w-0 text-sm">
      <p className="flex flex-wrap items-center gap-2 font-semibold text-navy-900">
        {address.name}
        {type && address.type && <Badge tone="neutral">{TYPE_LABEL[address.type]}</Badge>}
        {isDefault && <Badge tone="brand">Default</Badge>}
      </p>
      {formatAddressLines(address).map((l) => (
        <p key={l} className="mt-0.5 text-gray-600">
          {l}
        </p>
      ))}
      <p className="mt-1 text-gray-600">
        Phone: <span className="font-medium text-navy-900">{displayPhone(address.phone)}</span>
      </p>
    </div>
  );
}
