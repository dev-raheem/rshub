import type { Metadata } from 'next';
import { HelpCenter, type HelpSettings } from '@/components/account/support/help-center';
import { getPublic } from '@/lib/server-api';

export const metadata: Metadata = {
  title: 'Help centre & customer support',
  description: 'Track orders, cancel or return items, check refunds and contact RSHUB customer support.',
  alternates: { canonical: '/support' },
};

async function loadSettings(): Promise<HelpSettings | null> {
  try {
    return await getPublic<HelpSettings>('/settings/public', { tags: ['settings'], life: 'hours' });
  } catch {
    return null;
  }
}

export default async function Page() {
  const settings = await loadSettings();
  return <HelpCenter settings={settings} />;
}
