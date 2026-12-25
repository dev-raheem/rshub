import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId } from '@rshub/shared';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators.js';
import { pageQuerySchema } from '../../common/http/pagination.js';
import { InvoicesService, type AdminInvoicesQuery } from './invoices.service.js';
import { sendPdf } from './pdf-response.js';
import { dateBound } from './query-dates.js';

const adminInvoicesQuerySchema = pageQuerySchema.extend({
  sellerId: zId.optional(),
  financialYear: z.string().regex(/^\d{4}-\d{2}$/, 'Use the format 2026-27').optional(),
  /** issued on/after (YYYY-MM-DD = start of that IST day, or ISO date-time) */
  from: dateBound('start').optional(),
  /** issued on/before (YYYY-MM-DD = end of that IST day, or ISO date-time) */
  to: dateBound('end').optional(),
  /** invoice number or order number (partial match) */
  q: z.string().trim().min(1).max(40).optional(),
});

@ApiTags('invoices')
@Controller()
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  /** Customer: download the GST invoice for one package of their order. */
  @Get('orders/:orderId/shipments/:shipmentId/invoice')
  async customerInvoice(
    @CurrentUser() user: AuthUser,
    @Param('orderId', { schema: zId }) orderId: string,
    @Param('shipmentId', { schema: zId }) shipmentId: string,
    @Res() res: Response,
  ) {
    const id = await this.invoices.idForCustomer(user.id, orderId, shipmentId);
    const pdf = await this.invoices.pdf(id);
    sendPdf(res, pdf.buffer, pdf.fileName);
  }

  @Get('admin/invoices')
  @RequirePermissions('invoices.read')
  list(@Query({ schema: adminInvoicesQuerySchema }) q: AdminInvoicesQuery) {
    return this.invoices.list(q);
  }

  @Get('admin/invoices/:id/pdf')
  @RequirePermissions('invoices.read')
  async adminPdf(@Param('id', { schema: zId }) id: string, @Res() res: Response) {
    const pdf = await this.invoices.pdf(id);
    sendPdf(res, pdf.buffer, pdf.fileName);
  }
}
