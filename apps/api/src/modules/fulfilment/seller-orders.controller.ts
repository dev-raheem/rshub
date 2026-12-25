import { Body, Controller, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentSellerId, CurrentUser, RequireSeller } from '../../common/auth/decorators.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { sendPdf } from '../invoices/pdf-response.js';
import type { SellerOrderDetail } from './fulfilment.dto.js';
import {
  cancelShipmentSchema,
  packSchema,
  sellerOrdersQuerySchema,
  sellerStatusSchema,
  shipmentIdParam,
  shipSchema,
  type PackInput,
  type SellerOrdersQuery,
  type SellerStatusInput,
  type ShipInput,
} from './fulfilment.schemas.js';
import { SellerOrdersService } from './seller-orders.service.js';
import { ShipmentActionsService, type FulfilmentActor } from './shipment-actions.service.js';

type SellerActor = FulfilmentActor & { kind: 'SELLER' };

/**
 * Seller panel — Orders. One row per package (Shipment) of the caller's store; every route is scoped
 * by the caller's sellerId (another seller's package is a 404). Mutations return the refreshed detail.
 */
@ApiTags('seller-orders')
@RequireSeller()
@Controller('seller/orders')
export class SellerOrdersController {
  constructor(
    private readonly orders: SellerOrdersService,
    private readonly actions: ShipmentActionsService,
    private readonly invoices: InvoicesService,
  ) {}

  private actor(user: AuthUser, sellerId: string): SellerActor {
    return { kind: 'SELLER', userId: user.id, sellerId };
  }

  @Get()
  list(@CurrentSellerId() sellerId: string, @Query({ schema: sellerOrdersQuerySchema }) q: SellerOrdersQuery) {
    return this.orders.list(sellerId, q);
  }

  @Get('counts')
  counts(@CurrentSellerId() sellerId: string) {
    return this.orders.counts(sellerId);
  }

  @Get(':shipmentId')
  detail(@CurrentSellerId() sellerId: string, @Param('shipmentId', { schema: shipmentIdParam }) shipmentId: string): Promise<SellerOrderDetail> {
    return this.orders.detail(sellerId, shipmentId);
  }

  @Post(':shipmentId/accept')
  @HttpCode(200)
  async accept(@CurrentUser() user: AuthUser, @CurrentSellerId() sellerId: string, @Param('shipmentId', { schema: shipmentIdParam }) shipmentId: string) {
    await this.actions.accept(shipmentId, this.actor(user, sellerId));
    return this.orders.detail(sellerId, shipmentId);
  }

  @Post(':shipmentId/pack')
  @HttpCode(200)
  async pack(
    @CurrentUser() user: AuthUser,
    @CurrentSellerId() sellerId: string,
    @Param('shipmentId', { schema: shipmentIdParam }) shipmentId: string,
    @Body({ schema: packSchema }) body: PackInput,
  ) {
    await this.actions.pack(shipmentId, body, this.actor(user, sellerId));
    return this.orders.detail(sellerId, shipmentId);
  }

  @Post(':shipmentId/ship')
  @HttpCode(200)
  async ship(
    @CurrentUser() user: AuthUser,
    @CurrentSellerId() sellerId: string,
    @Param('shipmentId', { schema: shipmentIdParam }) shipmentId: string,
    @Body({ schema: shipSchema }) body: ShipInput,
  ) {
    await this.actions.ship(shipmentId, body, this.actor(user, sellerId));
    return this.orders.detail(sellerId, shipmentId);
  }

  @Post(':shipmentId/status')
  @HttpCode(200)
  async status(
    @CurrentUser() user: AuthUser,
    @CurrentSellerId() sellerId: string,
    @Param('shipmentId', { schema: shipmentIdParam }) shipmentId: string,
    @Body({ schema: sellerStatusSchema }) body: SellerStatusInput,
  ) {
    await this.actions.sellerStatus(shipmentId, body, this.actor(user, sellerId));
    return this.orders.detail(sellerId, shipmentId);
  }

  @Post(':shipmentId/cancel')
  @HttpCode(200)
  async cancel(
    @CurrentUser() user: AuthUser,
    @CurrentSellerId() sellerId: string,
    @Param('shipmentId', { schema: shipmentIdParam }) shipmentId: string,
    @Body({ schema: cancelShipmentSchema }) body: { reason: string },
  ) {
    await this.actions.sellerCancel(shipmentId, body.reason, this.actor(user, sellerId));
    return this.orders.detail(sellerId, shipmentId);
  }

  /** Packing slip PDF (manual shipping) or a redirect to the Shiprocket courier label. */
  @Get(':shipmentId/label')
  async label(@CurrentSellerId() sellerId: string, @Param('shipmentId', { schema: shipmentIdParam }) shipmentId: string, @Res() res: Response) {
    const label = await this.orders.label(sellerId, shipmentId);
    if (label.kind === 'redirect') {
      res.setHeader('Cache-Control', 'private, no-store');
      res.redirect(302, label.url);
      return;
    }
    sendPdf(res, label.buffer, label.fileName, 'inline');
  }

  /** GST tax invoice PDF for this package (issued when it was packed). */
  @Get(':shipmentId/invoice')
  async invoice(@CurrentSellerId() sellerId: string, @Param('shipmentId', { schema: shipmentIdParam }) shipmentId: string, @Res() res: Response) {
    const id = await this.invoices.idForSeller(sellerId, shipmentId);
    const pdf = await this.invoices.pdf(id);
    sendPdf(res, pdf.buffer, pdf.fileName);
  }
}
