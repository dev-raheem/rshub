import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId } from '@rshub/shared';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators.js';
import { pageQuerySchema } from '../../common/http/pagination.js';
import { CustomersService } from './customers.service.js';

const customerQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().min(1).max(120).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'DELETED']).optional(),
  sort: z.enum(['newest', 'oldest', 'name']).default('newest'),
});

const dataRequestQuerySchema = pageQuerySchema.extend({
  status: z.enum(['PENDING', 'COMPLETED', 'REJECTED']).optional(),
  type: z.enum(['EXPORT', 'DELETE']).optional(),
});

const reasonSchema = z.object({ reason: z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(500) });
const noteSchema = z.object({ note: z.string().trim().min(3, 'Add a note for the customer (at least 3 characters)').max(500) });

@ApiTags('admin: customers')
@Controller('admin')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get('customers')
  @RequirePermissions('customers.read')
  list(@Query({ schema: customerQuerySchema }) q: z.infer<typeof customerQuerySchema>) {
    return this.customers.list(q);
  }

  @Get('customers/:id')
  @RequirePermissions('customers.read')
  detail(@Param('id', { schema: zId }) id: string) {
    return this.customers.detail(id);
  }

  @Post('customers/:id/suspend')
  @HttpCode(200)
  @RequirePermissions('customers.manage')
  suspend(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: zId }) id: string,
    @Body({ schema: reasonSchema }) body: z.infer<typeof reasonSchema>,
  ) {
    return this.customers.suspend(actor, id, body.reason);
  }

  @Post('customers/:id/reactivate')
  @HttpCode(200)
  @RequirePermissions('customers.manage')
  reactivate(@CurrentUser() actor: AuthUser, @Param('id', { schema: zId }) id: string) {
    return this.customers.reactivate(actor, id);
  }

  @Get('data-requests')
  @RequirePermissions('customers.manage')
  dataRequests(@Query({ schema: dataRequestQuerySchema }) q: z.infer<typeof dataRequestQuerySchema>) {
    return this.customers.listDataRequests(q);
  }

  @Post('data-requests/:id/complete')
  @HttpCode(200)
  @RequirePermissions('customers.manage')
  complete(@CurrentUser() actor: AuthUser, @Param('id', { schema: zId }) id: string) {
    return this.customers.completeDataRequest(actor, id);
  }

  @Post('data-requests/:id/reject')
  @HttpCode(200)
  @RequirePermissions('customers.manage')
  reject(@Param('id', { schema: zId }) id: string, @Body({ schema: noteSchema }) body: z.infer<typeof noteSchema>) {
    return this.customers.rejectDataRequest(id, body.note);
  }
}
