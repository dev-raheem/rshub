import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId } from '@rshub/shared';
import { z } from 'zod';
import { RequirePermissions } from '../../common/auth/decorators.js';
import { pageQuerySchema, paginated, skipTake } from '../../common/http/pagination.js';
import { Prisma, PrismaService } from '../../common/prisma/prisma.service.js';
import { parseBound, zDateOrDateTime } from './ist-dates.js';

const auditQuerySchema = pageQuerySchema.extend({
  actorId: zId.optional(),
  /** prefix match, e.g. "staff." or "customer.suspend" */
  action: z.string().trim().min(1).max(80).optional(),
  entityType: z.string().trim().min(1).max(60).optional(),
  entityId: z.string().trim().min(1).max(120).optional(),
  from: zDateOrDateTime.optional(),
  to: zDateOrDateTime.optional(),
});

export interface AuditLogView {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: string;
  actor: { id: string; name: string; email: string | null } | null;
}

@ApiTags('admin: audit')
@Controller('admin/audit-logs')
export class AuditLogsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @RequirePermissions('audit.read')
  async list(@Query({ schema: auditQuerySchema }) q: z.infer<typeof auditQuerySchema>) {
    const createdAt: Prisma.DateTimeFilter = {};
    if (q.from) createdAt.gte = parseBound(q.from, 'from');
    if (q.to) createdAt.lt = parseBound(q.to, 'to');
    const where: Prisma.AuditLogWhereInput = {
      ...(q.actorId ? { actorId: q.actorId } : {}),
      ...(q.action ? { action: { startsWith: q.action } } : {}),
      ...(q.entityType ? { entityType: q.entityType } : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.from || q.to ? { createdAt } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        include: { actor: { select: { id: true, name: true, email: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(q),
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    const items: AuditLogView[] = rows.map((r) => ({
      id: r.id,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      before: r.before ?? null,
      after: r.after ?? null,
      ip: r.ip,
      userAgent: r.userAgent,
      requestId: r.requestId,
      createdAt: r.createdAt.toISOString(),
      actor: r.actor,
    }));
    return paginated(items, total, q);
  }
}
