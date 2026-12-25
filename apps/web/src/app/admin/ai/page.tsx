import type { Metadata } from 'next';
import { AiAssistantView } from '@/components/admin/views/finance-content-views';

export const metadata: Metadata = { title: 'AI Assistant' };

export default function Page() {
  return <AiAssistantView />;
}
