import { AuthGate } from '@/components/auth-gate';
import { AiChat } from '@/components/chat';

export default function SupportChatScreen() {
  return (
    <AuthGate message="Sign in so the assistant can look up your orders.">
      <AiChat
        endpoint="/ai/support/chat"
        icon="chat"
        intro="Hi! I can check your order status, delivery tracking, returns and refunds. If I can't fix it, I'll raise a ticket with our support team."
        suggestions={['Where is my order?', 'How do I return an item?', 'When will I get my refund?', 'Cancel my order']}
      />
    </AuthGate>
  );
}
