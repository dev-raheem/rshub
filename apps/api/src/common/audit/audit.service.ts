import { Injectable, Logger } from '@nestjs/common';
import { RequestContext } from '../http/request-context.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  /** defaults to the authenticated user of the current request */
  actorId?: string | null;
}

const REDACT = /password|secret|token|hash|encrypted|accountNumber|pan$/i;

function redact(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined || depth > 6) return value ?? null;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = REDACT.test(k) ? '[redacted]' : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * Append-only audit trail for every admin / seller mutation and security-relevant event.
 * Call inside the same transaction as the change when you pass `tx`, so the log can't diverge.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, tx?: Tx): Promise<void> {
    const ctx = RequestContext.get();
    const data = {
      actorId: entry.actorId === undefined ? (ctx?.userId ?? null) : entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      before: (redact(entry.before) ?? undefined) as never,
      after: (redact(entry.after) ?? undefined) as never,
      ip: ctx?.ip ?? null,
      userAgent: ctx?.userAgent ?? null,
      requestId: ctx?.requestId ?? null,
    };
    try {
      await (tx ?? this.prisma).auditLog.create({ data });
    } catch (err) {
      // Inside a transaction we must propagate so the change rolls back with its audit record.
      if (tx) throw err;
      this.logger.error(`Failed to write audit log ${entry.action}: ${(err as Error).message}`);
    }
  }
}
