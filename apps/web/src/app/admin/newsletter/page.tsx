import type { Metadata } from 'next';
import { NewsletterView } from '@/components/admin/views/finance-content-views';

export const metadata: Metadata = { title: 'Newsletter' };

export default function Page() {
  return <NewsletterView />;
}
