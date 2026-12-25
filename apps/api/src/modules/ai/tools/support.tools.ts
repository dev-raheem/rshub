import { Injectable } from '@nestjs/common';
import {
  CUSTOMER_CANCELLABLE,
  RETURN_REASON_LABELS,
  STATUS_LABELS,
  type OrderStatus,
} from '@rshub/shared';
import { z } from 'zod';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { SettingsService } from '../../../common/settings/settings.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { formatIstDate, formatIstDateTime, money, truncateText } from '../ai-format.js';
import { type AgentTool, defineTool, ToolError } from '../agent/agent-tool.js';
import type { AssistantContext } from './tool-context.js';

const orderNumberField = z
  .string()
  .trim()
  .min(3)
  .max(40)
  .transform((v) => v.replace(/^#/, '').trim())
  .describe('The order number exactly as shown to the customer, e.g. "RS2612240001".');

const myOrdersSchema = z.object({ limit: z.number().int().min(1).max(10).default(5).describe('How many recent orders (max 10).') });
const orderSchema = z.object({ orderNumber: orderNumberField });
const policiesSchema = z.object({});
const ticketSchema = z.object({
  subject: z.string().trim().min(3).max(150).describe('Short summary of the issue.'),
  message: z.string().trim().min(5).max(4000).describe("Factual description of the customer's problem and what they need."),
  orderNumber: orderNumberField.optional(),
});

const OPEN_RETURN_STATUSES = ['REQUESTED', 'APPROVED', 'PICKED_UP', 'RECEIVED', 'REFUND_INITIATED'] as const;

function label(status: OrderStatus): string {
  return STATUS_LABELS[status] ?? status;
}

function requireUserId(ctx: AssistantContext): string {
  // the support controller requires a session; this is defence in depth
  if (!ctx.user) throw new ToolError('The customer is not signed in.');
  return ctx.user.id;
}

/**
 * Support assistant tools. EVERY query is scoped to the signed-in customer's userId taken from the
 * request context — an order number supplied by the model is only ever looked up within that scope,
 * so another customer's order is indistinguishable from a non-existent one.
 */
@Injectable()
export class SupportTools {
  readonly tools: AgentTool<AssistantContext>[];

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
  ) {
    this.tools = [
      defineTool<AssistantContext, typeof myOrdersSchema>({
        name: 'get_my_orders',
        description: "The customer's most recent orders with status, total and items.",
        schema: myOrdersSchema,
        execute: (input, ctx) => this.myOrders(requireUserId(ctx), input.limit),
      }),
      defineTool<AssistantContext, typeof orderSchema>({
        name: 'get_order_details',
        description: "Details of one of the customer's orders: items and their statuses, shipments with courier tracking, payment and refunds.",
        schema: orderSchema,
        execute: (input, ctx) => this.orderDetails(requireUserId(ctx), input.orderNumber),
      }),
      defineTool<AssistantContext, typeof orderSchema>({
        name: 'get_return_eligibility',
        description: 'Whether each item of one of the customer\'s orders can be returned now, and why not if it can\'t.',
        schema: orderSchema,
        execute: (input, ctx) => this.returnEligibility(requireUserId(ctx), input.orderNumber),
      }),
      defineTool<AssistantContext, typeof policiesSchema>({
        name: 'get_policies',
        description: 'Current RSHUB policies from platform settings: return window, shipping fee and free-delivery threshold, cash on delivery rules, cancellation rule and grievance officer contact.',
        schema: policiesSchema,
        execute: () => this.policies(),
      }),
      defineTool<AssistantContext, typeof ticketSchema>({
        name: 'create_support_ticket',
        description: 'Escalate to the human support team by opening a support ticket for this customer (one per conversation; calling again returns the existing open ticket).',
        schema: ticketSchema,
        execute: (input, ctx) => this.createTicket(ctx, input),
      }),
    ];
  }

  private async findOrder(userId: string, orderNumber: string) {
    const order = await this.prisma.order.findFirst({
      where: { userId, orderNumber: { equals: orderNumber, mode: 'insensitive' } },
      select: { id: true },
    });
    if (!order) throw new ToolError(`No order with number ${orderNumber} was found on this customer's account.`);
    return order.id;
  }

  async myOrders(userId: string, limit: number) {
    const orders = await this.prisma.order.findMany({
      where: { userId },
      orderBy: { placedAt: 'desc' },
      take: limit,
      select: {
        orderNumber: true, status: true, paymentMethod: true, paymentStatus: true, totalPaise: true, placedAt: true, deliveredAt: true,
        items: { select: { title: true, quantity: true, status: true }, orderBy: { createdAt: 'asc' } },
      },
    });
    const total = await this.prisma.order.count({ where: { userId } });
    return {
      data: {
        totalOrdersOnAccount: total,
        orders: orders.map((o) => ({
          orderNumber: o.orderNumber,
          status: label(o.status),
          placedOn: formatIstDate(o.placedAt),
          deliveredOn: formatIstDate(o.deliveredAt),
          paymentMethod: o.paymentMethod === 'COD' ? 'Cash on delivery' : 'Online (Razorpay)',
          paymentStatus: o.paymentStatus,
          total: money(o.totalPaise),
          items: o.items.slice(0, 5).map((i) => ({ title: truncateText(i.title, 90), quantity: i.quantity, status: label(i.status) })),
          moreItems: Math.max(0, o.items.length - 5),
        })),
      },
    };
  }

  async orderDetails(userId: string, orderNumber: string) {
    const orderId = await this.findOrder(userId, orderNumber);
    const o = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        orderNumber: true, status: true, paymentMethod: true, paymentStatus: true, placedAt: true, confirmedAt: true,
        deliveredAt: true, cancelledAt: true, cancelReason: true, expiresAt: true, couponCode: true,
        itemsTotalPaise: true, couponDiscountPaise: true, shippingPaise: true, codFeePaise: true, totalPaise: true,
        shippingAddress: true,
        items: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true, title: true, variantTitle: true, quantity: true, unitPricePaise: true, lineTotalPaise: true, status: true,
            deliveredAt: true, cancelledAt: true, returnWindowEndsAt: true, shipmentId: true, seller: { select: { storeName: true } },
          },
        },
        shipments: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true, status: true, courierName: true, awbCode: true, trackingUrl: true, expectedDeliveryAt: true, shippedAt: true, deliveredAt: true,
            events: { orderBy: { occurredAt: 'desc' }, take: 5, select: { status: true, description: true, location: true, occurredAt: true } },
          },
        },
        refunds: { orderBy: { createdAt: 'asc' }, select: { amountPaise: true, status: true, method: true, createdAt: true, processedAt: true } },
        returnRequests: { orderBy: { createdAt: 'desc' }, select: { orderItemId: true, status: true, reason: true, createdAt: true } },
      },
    });
    const addr = (o.shippingAddress ?? {}) as { city?: string; pincode?: string };
    const shipmentIndex = new Map(o.shipments.map((s, i) => [s.id, i + 1]));
    return {
      data: {
        orderNumber: o.orderNumber,
        status: label(o.status),
        placedOn: formatIstDateTime(o.placedAt),
        confirmedOn: formatIstDateTime(o.confirmedAt),
        deliveredOn: formatIstDateTime(o.deliveredAt),
        cancelledOn: formatIstDateTime(o.cancelledAt),
        cancelReason: o.cancelReason,
        paymentMethod: o.paymentMethod === 'COD' ? 'Cash on delivery' : 'Online (Razorpay)',
        paymentStatus: o.paymentStatus,
        ...(o.status === 'PENDING_PAYMENT' && o.expiresAt ? { paymentDeadline: formatIstDateTime(o.expiresAt) } : {}),
        // data minimisation: only the delivery city/PIN, never the full address or phone
        deliverTo: [addr.city, addr.pincode].filter(Boolean).join(' ') || null,
        amounts: {
          items: money(o.itemsTotalPaise),
          couponDiscount: money(o.couponDiscountPaise),
          couponCode: o.couponCode,
          shipping: money(o.shippingPaise),
          codFee: money(o.codFeePaise),
          total: money(o.totalPaise),
        },
        items: o.items.map((i) => {
          const ret = o.returnRequests.find((r) => r.orderItemId === i.id);
          return {
            title: truncateText(i.title, 120),
            variant: i.variantTitle,
            seller: i.seller.storeName,
            quantity: i.quantity,
            unitPrice: money(i.unitPricePaise),
            lineTotal: money(i.lineTotalPaise),
            status: label(i.status),
            canCancel: CUSTOMER_CANCELLABLE.includes(i.status),
            deliveredOn: formatIstDate(i.deliveredAt),
            returnWindowEnds: formatIstDate(i.returnWindowEndsAt),
            shipment: i.shipmentId ? `Package ${shipmentIndex.get(i.shipmentId)}` : null,
            returnRequest: ret ? { status: ret.status, reason: RETURN_REASON_LABELS[ret.reason], requestedOn: formatIstDate(ret.createdAt) } : null,
          };
        }),
        shipments: o.shipments.map((s, idx) => ({
          package: `Package ${idx + 1}`,
          status: label(s.status),
          courier: s.courierName,
          trackingNumber: s.awbCode,
          trackingUrl: s.trackingUrl,
          expectedDelivery: formatIstDate(s.expectedDeliveryAt),
          shippedOn: formatIstDate(s.shippedAt),
          deliveredOn: formatIstDate(s.deliveredAt),
          latestEvents: s.events.map((e) => ({ status: e.status ? label(e.status) : null, description: truncateText(e.description, 160), location: e.location, at: formatIstDateTime(e.occurredAt) })),
        })),
        refunds: o.refunds.map((r) => ({
          amount: money(r.amountPaise),
          status: r.status,
          method: r.method === 'MANUAL' ? 'Bank/UPI transfer (cash on delivery order)' : 'Back to original payment method',
          initiatedOn: formatIstDate(r.createdAt),
          processedOn: formatIstDate(r.processedAt),
        })),
      },
    };
  }

  async returnEligibility(userId: string, orderNumber: string) {
    const orderId = await this.findOrder(userId, orderNumber);
    const items = await this.prisma.orderItem.findMany({
      where: { orderId, order: { userId } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true, title: true, status: true, isReturnable: true, returnWindowDays: true, returnWindowEndsAt: true, deliveredAt: true,
        returnRequests: { select: { status: true }, orderBy: { createdAt: 'desc' } },
      },
    });
    const now = Date.now();
    return {
      data: {
        orderNumber,
        items: items.map((i) => {
          const windowEnds = i.returnWindowEndsAt ?? (i.deliveredAt ? new Date(i.deliveredAt.getTime() + i.returnWindowDays * 86_400_000) : null);
          const open = i.returnRequests.find((r) => (OPEN_RETURN_STATUSES as readonly string[]).includes(r.status));
          let eligible = false;
          let reason: string;
          if (!i.isReturnable) reason = 'This item is marked non-returnable by the seller.';
          else if (open) reason = `A return request is already in progress (status: ${open.status}).`;
          else if (i.status !== 'DELIVERED') reason = `Returns can be requested only after delivery. Current status: ${label(i.status)}.`;
          else if (!windowEnds || windowEnds.getTime() < now) reason = `The ${i.returnWindowDays}-day return window has ended${windowEnds ? ` (${formatIstDate(windowEnds)})` : ''}.`;
          else {
            eligible = true;
            reason = `Eligible: request a return from My Orders before ${formatIstDate(windowEnds)}.`;
          }
          return { title: truncateText(i.title, 120), status: label(i.status), eligible, reason, returnWindowEnds: formatIstDate(windowEnds) };
        }),
      },
    };
  }

  async policies() {
    const s = await this.settings.all();
    const pricing = await this.settings.pricingSettings();
    const officer = (s['platform.grievanceOfficer'] ?? {}) as { name?: string; email?: string; phone?: string; address?: string };
    return {
      data: {
        returns: {
          defaultWindowDays: Number(s['returns.defaultWindowDays']),
          note: 'Each product page shows its own return window; some products are non-returnable.',
        },
        shipping: {
          fee: money(pricing.shippingFeePaise),
          freeDeliveryFrom: money(pricing.freeShippingThresholdPaise),
        },
        cashOnDelivery: {
          enabled: pricing.codEnabled,
          fee: money(pricing.codFeePaise),
          maxOrderValue: money(pricing.codMaxOrderPaise),
          note: 'Cash on delivery also depends on each product allowing it.',
        },
        onlinePayments: { enabled: Boolean(s['payment.razorpayEnabled']), provider: 'Razorpay (UPI, cards, net banking, wallets)' },
        cancellation: `Customers can cancel an item until it is shipped (statuses: ${CUSTOMER_CANCELLABLE.map((x) => STATUS_LABELS[x]).join(', ')}).`,
        grievanceOfficer: { name: officer.name ?? null, email: officer.email ?? null, phone: officer.phone || null, address: officer.address || null },
      },
    };
  }

  async createTicket(ctx: AssistantContext, input: z.output<typeof ticketSchema>) {
    const userId = requireUserId(ctx);
    const orderId = input.orderNumber ? await this.findOrder(userId, input.orderNumber) : null;
    const existing = await this.prisma.supportTicket.findFirst({
      where: { userId, aiConversationId: ctx.conversationId, status: { in: ['OPEN', 'IN_PROGRESS'] } },
      select: { id: true, subject: true, status: true, createdAt: true },
    });
    if (existing) {
      return {
        data: { ticketId: existing.id, reference: ticketReference(existing.id), status: existing.status, alreadyOpen: true, subject: existing.subject },
        effects: { escalated: true },
      };
    }
    const ticket = await this.prisma.$transaction(async (tx) => {
      const t = await tx.supportTicket.create({
        data: { userId, orderId, subject: input.subject, aiConversationId: ctx.conversationId },
        select: { id: true, status: true },
      });
      await tx.supportMessage.create({ data: { ticketId: t.id, authorId: userId, isStaff: false, body: input.message } });
      return t;
    });
    await this.notifications.notifyAdmins('support.manage', {
      type: 'SUPPORT',
      title: 'New support ticket (from AI assistant)',
      body: truncateText(input.subject, 120),
      data: { ticketId: ticket.id },
    });
    return {
      data: { ticketId: ticket.id, reference: ticketReference(ticket.id), status: ticket.status, alreadyOpen: false, subject: input.subject },
      effects: { escalated: true },
    };
  }
}

export function ticketReference(id: string): string {
  return `#${id.slice(-8).toUpperCase()}`;
}
