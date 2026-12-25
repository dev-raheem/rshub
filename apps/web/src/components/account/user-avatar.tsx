import type { SessionUser } from '@rshub/shared';
import { SmartImage } from '@/components/ui/smart-image';
import { initials } from './format';

export function UserAvatar({ user, size = 40 }: { user: Pick<SessionUser, 'name' | 'avatarUrl'>; size?: number }) {
  if (user.avatarUrl) {
    return (
      <span className="relative shrink-0 overflow-hidden rounded-full bg-gray-100 ring-2 ring-white" style={{ width: size, height: size }}>
        <SmartImage src={user.avatarUrl} alt={user.name} fill sizes={`${size}px`} className="object-cover" />
      </span>
    );
  }
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 font-display font-bold text-white ring-2 ring-white"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      aria-hidden
    >
      {initials(user.name)}
    </span>
  );
}
