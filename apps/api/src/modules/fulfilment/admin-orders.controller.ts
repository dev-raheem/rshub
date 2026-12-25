import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId } from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators.js';
import { AdminOrdersService } from './admin-orders.service.js';
import type { AdminOrderDetail } from './fulfilment.dto.js';
import {
  adminCancelSchema,
  adminOrdersQuerySchema,
  adminShipmentsQuerySchema,
  adminStatusSchema,
  type AdminCancelInput,
  type AdminOrdersQuery,
  type AdminShipmentsQuery,
  type AdminStatusInput,
} from './fulfilment.schemas.js';
import { ShipmentActionsService } from './shipment-actions.service.js';
import { CourierTrackingService } from './shipping/courier-tracking.service.js';

/** Admin panel — Orders & Shipments (RBAC: orders.read to view, orders.manage to change). */
@ApiTags('admin-orders')
@Controller('admin')
export class AdminOrdersController {
  constructor(
    private readonly orders: AdminOrdersService,
    private readonly actions: ShipmentActionsService,
    private readonly tracking: CourierTrackingService,
  ) {}

  @Get('orders')
  @RequirePermissions('orders.read')
  list(@Query({ schema: adminOrdersQuerySchema }) q: AdminOrdersQuery) {
    return this.orders.list(q);
  }

  @Get('orders/:id')
  @RequirePermissions('orders.read')
  detail(@Param('id', { schema: zId }) id: string): Promise<AdminOrderDetail> {
    return this.orders.detail(id);
  }

  /** Cancel specific items (or every cancellable item) of an order; stock is released, refunds follow. */
  @Post('orders/:id/cancel')
  @HttpCode(200)
  @RequirePermissions('orders.manage')
  async cancel(@CurrentUser() user: AuthUser, @Param('id', { schema: zId }) id: string, @Body({ schema: adminCancelSchema }) body: AdminCancelInput) {
    const { itemIds } = await this.actions.adminCancel(id, body, { kind: 'ADMIN', userId: user.id });
    return { cancelledItemIds: itemIds, order: await this.orders.detail(id) };
  }

  @Get('shipments')
  @RequirePermissions('orders.read')
  shipments(@Query({ schema: adminShipmentsQuerySchema }) q: AdminShipmentsQuery) {
    return this.orders.shipments(q);
  }

  /** Status override for a package: any legal transition for the ADMIN actor. */
  @Post('shipments/:id/status')
  @HttpCode(200)
  @RequirePermissions('orders.manage')
  async status(@CurrentUser() user: AuthUser, @Param('id', { schema: zId }) id: string, @Body({ schema: adminStatusSchema }) body: AdminStatusInput) {
    const orderId = await this.orders.orderIdOfShipment(id);
    await this.actions.adminStatus(id, body, { kind: 'ADMIN', userId: user.id });
    return this.orders.detail(orderId);
  }

  /** Pull the latest courier scans from Shiprocket (fallback when webhooks were missed). */
  @Post('shipments/:id/sync-tracking')
  @HttpCode(200)
  @RequirePermissions('orders.manage')
  async syncTracking(@Param('id', { schema: zId }) id: string) {
    const orderId = await this.orders.orderIdOfShipment(id);
    const result = await this.tracking.syncShipment(id);
    return { ...result, order: await this.orders.detail(orderId) };
  }
}
