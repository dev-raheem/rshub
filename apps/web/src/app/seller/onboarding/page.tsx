import type { Metadata } from 'next';
import { OnboardingPage } from '@/components/seller/onboarding/onboarding-view';

export const metadata: Metadata = { title: 'Start selling' };

export default function SellerOnboardingPage() {
  return <OnboardingPage />;
}
