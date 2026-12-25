import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { AiProductContent } from '@rshub/shared';
import type { AuthUser } from '../../../common/auth/auth-context.js';
import { AppException } from '../../../common/errors/app-exception.js';
import { AppConfig } from '../../../config/app-config.js';
import { AiErrorCode, CONTENT_MAX_TOKENS } from '../ai.constants.js';
import { UsageLimitsService } from '../agent/usage-limits.service.js';
import { PRODUCT_CONTENT_SYSTEM_PROMPT } from '../prompts.js';
import { AI_PROVIDER, type AiProvider } from '../providers/ai-provider.js';
import { normalizeProductContent, PRODUCT_CONTENT_JSON_SCHEMA, productContentPrompt, type ProductContentRequest } from './product-content.js';

/**
 * Listing copy generator for sellers and catalog staff. Uses structured output (JSON schema) on the
 * fast model, validates and normalises the result, and never persists anything.
 */
@Injectable()
export class ProductContentService {
  private readonly logger = new Logger(ProductContentService.name);

  constructor(
    @Optional() @Inject(AI_PROVIDER) private readonly provider: AiProvider | null,
    private readonly config: AppConfig,
    private readonly usage: UsageLimitsService,
  ) {}

  /** Approved sellers and staff with catalog.manage. */
  static canUse(user: AuthUser): boolean {
    return user.seller?.status === 'APPROVED' || user.permissions.includes('catalog.manage');
  }

  async generate(user: AuthUser, input: ProductContentRequest): Promise<AiProductContent> {
    if (!ProductContentService.canUse(user)) {
      throw AppException.forbidden('Only approved sellers and catalogue staff can generate product content.');
    }
    if (!this.provider) throw AppException.notConfigured('AI assistant');
    await this.usage.consume('CONTENT', user.id);

    const res = await this.provider.chat({
      model: this.config.env.AI_MODEL_FAST,
      system: PRODUCT_CONTENT_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: productContentPrompt(input) }],
      tools: [],
      maxTokens: CONTENT_MAX_TOKENS,
      effort: 'low',
      outputSchema: PRODUCT_CONTENT_JSON_SCHEMA,
      endUserId: user.id,
    });
    if (res.stopReason === 'refusal') {
      throw AppException.unprocessable("We couldn't generate content for this product. Please review the details and try again.", AiErrorCode.AI_REFUSED);
    }
    const content = res.stopReason === 'max_tokens' ? null : normalizeProductContent(res.text);
    if (!content) {
      this.logger.warn(`Product content output rejected (stop=${res.stopReason}, ${res.text.length} chars)`);
      throw new AppException(502, AiErrorCode.AI_BAD_OUTPUT, 'The generated content was incomplete. Please try again.');
    }
    return content;
  }
}
