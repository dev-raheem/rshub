import type { FactoryProvider } from '@nestjs/common';
import { AppConfig } from '../../../config/app-config.js';
import { AI_PROVIDER, type AiProvider } from './ai-provider.js';
import { AnthropicProvider } from './anthropic.provider.js';

/**
 * Resolves the configured provider: AnthropicProvider when AI_PROVIDER=anthropic and an
 * ANTHROPIC_API_KEY is set, otherwise null (every AI endpoint then answers 503
 * INTEGRATION_NOT_CONFIGURED). Tests override AI_PROVIDER with a scripted fake.
 */
export const aiProviderFactory: FactoryProvider<AiProvider | null> = {
  provide: AI_PROVIDER,
  inject: [AppConfig],
  useFactory: (config: AppConfig): AiProvider | null => (config.integrations.ai ? new AnthropicProvider(config) : null),
};
