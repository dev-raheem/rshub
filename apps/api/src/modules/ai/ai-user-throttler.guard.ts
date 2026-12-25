import { type ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { AuthedRequest } from '../../common/auth/auth-context.js';

/**
 * Per-USER counterpart of the global (per-IP) ThrottlerGuard for the AI endpoints. The global guard
 * runs before authentication, so it can only key by IP; this guard runs after it (controller-level
 * @UseGuards) and applies the same @Throttle limits per signed-in user, so one account can't exceed
 * them from many IPs. Guests are already covered by the global per-IP guard and are skipped here.
 */
@Injectable()
export class AiUserThrottlerGuard extends ThrottlerGuard {
  protected override async shouldSkip(context: ExecutionContext): Promise<boolean> {
    return !context.switchToHttp().getRequest<AuthedRequest>().auth;
  }

  protected override async getTracker(req: Record<string, unknown>): Promise<string> {
    return `ai-user:${(req as unknown as AuthedRequest).auth?.user.id ?? 'anonymous'}`;
  }
}
