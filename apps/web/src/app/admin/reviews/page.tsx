import type { Metadata } from 'next';
import { ReviewsView } from '@/components/admin/views/finance-content-views';

export const metadata: Metadata = { title: 'Reviews' };

export default function Page() {
  return <ReviewsView />;
}
