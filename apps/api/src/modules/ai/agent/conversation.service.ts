import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Paginated } from '@rshub/shared';
import { AppException } from '../../../common/errors/app-exception.js';
import { paginated, skipTake } from '../../../common/http/pagination.js';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { RedisService } from '../../../common/redis/redis.service.js';
import type { AiConversationKind } from '../../../generated/prisma/client.js';
import { conversationTitle } from '../ai-format.js';
import { AiErrorCode, CONVERSATION_LOCK_MS, MAX_CONTEXT_MESSAGES } from '../ai.constants.js';
import type { AiConversationDetail, AiConversationSummary } from '../ai.dto.js';
import type { AiTurnMessage } from '../providers/ai-provider.js';
import type { TurnMessage } from './agent-runner.js';
import { buildReplayWindow } from './context-window.js';

/** Most recent messages returned by GET /ai/conversations/:id. */
const MAX_HISTORY_MESSAGES = 200;

export interface ResolvedConversation {
  id: string;
  isNew: boolean;
}

/**
 * Conversation ownership, bounded history and turn persistence.
 * Ownership: a signed-in user may only continue their own conversations; a guest (userId null) may
 * only continue guest conversations — the unguessable cuid acts as the guest's handle. A mismatch
 * (or a different assistant kind) is a 404 so ids can't be probed.
 */
@Injectable()
export class ConversationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async resolve(kind: AiConversationKind, conversationId: string | undefined, userId: string | null, firstMessage: string): Promise<ResolvedConversation> {
    if (conversationId) {
      const conv = await this.prisma.aiConversation.findUnique({ where: { id: conversationId }, select: { id: true, kind: true, userId: true } });
      if (!conv || conv.kind !== kind || conv.userId !== userId) throw AppException.notFound('Conversation');
      return { id: conv.id, isNew: false };
    }
    const created = await this.prisma.aiConversation.create({
      data: { kind, userId, title: conversationTitle(firstMessage) },
      select: { id: true },
    });
    return { id: created.id, isNew: true };
  }

  /** Remove a conversation created for a turn that then failed (nothing was persisted). */
  async discard(conversationId: string): Promise<void> {
    await this.prisma.aiConversation.deleteMany({ where: { id: conversationId, messages: { none: {} } } });
  }

  async loadWindow(conversationId: string): Promise<AiTurnMessage[]> {
    const rows = await this.prisma.aiMessage.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MAX_CONTEXT_MESSAGES,
      select: { role: true, content: true, blocks: true },
    });
    return buildReplayWindow(rows.reverse());
  }

  /** Persist one complete turn atomically, with strictly increasing timestamps after existing rows. */
  async persistTurn(conversationId: string, messages: TurnMessage[]): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const last = await tx.aiMessage.findFirst({
        where: { conversationId },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      const base = Math.max(Date.now(), (last?.createdAt.getTime() ?? 0) + 1);
      await tx.aiMessage.createMany({
        data: messages.map((m, i) => ({
          conversationId,
          role: m.role,
          content: m.content,
          blocks: (m.blocks ?? undefined) as never,
          tokensIn: m.tokensIn ?? null,
          tokensOut: m.tokensOut ?? null,
          createdAt: new Date(base + i),
        })),
      });
      await tx.aiConversation.update({ where: { id: conversationId }, data: { updatedAt: new Date(base + messages.length) } });
    });
  }

  // ── owner-facing history (GET/DELETE /ai/conversations) ──────────────────
  async list(userId: string, q: { kind?: AiConversationKind; page: number; pageSize: number }): Promise<Paginated<AiConversationSummary>> {
    const where = { userId, ...(q.kind ? { kind: q.kind } : {}), messages: { some: {} } };
    const [rows, total] = await Promise.all([
      this.prisma.aiConversation.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        ...skipTake(q),
        select: { id: true, kind: true, title: true, createdAt: true, updatedAt: true },
      }),
      this.prisma.aiConversation.count({ where }),
    ]);
    return paginated(rows.map(toSummary), total, q);
  }

  /** Owner-only; user/assistant text only (tool calls, tool results and empty steps are omitted). */
  async detail(userId: string, id: string): Promise<AiConversationDetail> {
    const conv = await this.prisma.aiConversation.findFirst({
      where: { id, userId },
      select: { id: true, kind: true, title: true, createdAt: true, updatedAt: true },
    });
    if (!conv) throw AppException.notFound('Conversation');
    const messages = await this.prisma.aiMessage.findMany({
      where: { conversationId: id, role: { in: ['USER', 'ASSISTANT'] }, content: { not: '' } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MAX_HISTORY_MESSAGES,
      select: { id: true, role: true, content: true, createdAt: true },
    });
    return {
      ...toSummary(conv),
      messages: messages.reverse().map((m) => ({
        id: m.id,
        role: m.role === 'USER' ? ('user' as const) : ('assistant' as const),
        content: m.content,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  async remove(userId: string, id: string): Promise<void> {
    const res = await this.prisma.aiConversation.deleteMany({ where: { id, userId } });
    if (res.count === 0) throw AppException.notFound('Conversation');
  }

  /**
   * Serialise turns per conversation so concurrent requests can't interleave tool calls. The lock
   * carries a random token and is released with compare-and-delete, so a lock that expired and was
   * taken by another request is never released by the original holder.
   */
  async withLock<T>(conversationId: string, fn: () => Promise<T>): Promise<T> {
    const key = `ai:lock:conv:${conversationId}`;
    const token = randomUUID();
    const ok = await this.redis.client.set(key, token, 'PX', CONVERSATION_LOCK_MS, 'NX');
    if (ok !== 'OK') {
      throw AppException.conflict('Your previous message is still being answered. Please wait a moment.', AiErrorCode.AI_CONVERSATION_BUSY);
    }
    try {
      return await fn();
    } finally {
      await this.redis.client
        .eval("if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end", 1, key, token)
        .catch(() => undefined);
    }
  }
}

function toSummary(c: { id: string; kind: AiConversationKind; title: string | null; createdAt: Date; updatedAt: Date }): AiConversationSummary {
  return { id: c.id, kind: c.kind, title: c.title, createdAt: c.createdAt.toISOString(), updatedAt: c.updatedAt.toISOString() };
}
