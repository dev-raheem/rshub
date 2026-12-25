import { Module } from '@nestjs/common';
import { AdminSupportController, SupportController } from './support.controller.js';
import { SupportService } from './support.service.js';

/** Customer support tickets (customer + staff views). Owner: platform-admin workstream. */
@Module({
  controllers: [SupportController, AdminSupportController],
  providers: [SupportService],
})
export class SupportModule {}
