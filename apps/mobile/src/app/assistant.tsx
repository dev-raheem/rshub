import { AiChat } from '@/components/chat';

export default function AssistantScreen() {
  return (
    <AiChat
      endpoint="/ai/shopping/chat"
      icon="sparkles"
      intro="Hi! I'm the RSHUB shopping assistant. Tell me what you're looking for and your budget, and I'll find products with live prices."
      suggestions={['Best mobile under ₹15,000', 'Laptop for students', 'Gift under ₹1,000', 'Suggest good earbuds']}
    />
  );
}
