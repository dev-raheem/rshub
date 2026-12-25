import { Module } from '@nestjs/common';
import { InvoicesController } from './invoices.controller.js';
import { InvoicesService } from './invoices.service.js';

/**
 * GST tax invoices (one per shipment, issued at pack time): numbering per seller per financial year,
 * on-demand PDF rendering cached in private storage, customer/admin downloads.
 */
@Module({ controllers: [InvoicesController], providers: [InvoicesService], exports: [InvoicesService] })
export class InvoicesModule {}
