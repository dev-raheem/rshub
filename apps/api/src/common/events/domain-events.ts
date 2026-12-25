import { Injectable, Logger } from '@nestjs/common';

/**
 * Typed in-process domain events so modules can react to each other without importing each other.
 * Emit AFTER the transaction that caused the event has committed. Handlers run sequentially; a
 * failing handler is logged and does not affect the emitter or other handlers.
 */
export interface DomainEventMap {
  /** items were cancelled (customer, seller, admin or system). Payments issues refunds for prepaid orders. */
  'order.items_cancelled': { orderId: string; itemIds: string[]; reason: string; actor: 'CUSTOMER' | 'SELLER' | 'ADMIN' | 'SYSTEM' };
  /** a shipment reached DELIVERED */
  'shipment.delivered': { orderId: string; shipmentId: string; sellerId: string };
  /** a returned item was received back by the seller/warehouse — refund should follow */
  'return.received': { returnRequestId: string; orderId: string; orderItemId: string };
  /** a product was created/updated/approved/archived — caches & search can refresh */
  'product.changed': { productId: string; sellerId: string; change: 'created' | 'updated' | 'approved' | 'rejected' | 'archived' | 'stock' };
  /** a seller's status changed (approved, rejected, suspended, reinstated) */
  'seller.status_changed': { sellerId: string; userId: string; status: string };
}

type Handler<K extends keyof DomainEventMap> = (payload: DomainEventMap[K]) => Promise<void> | void;

@Injectable()
export class DomainEvents {
  private readonly logger = new Logger(DomainEvents.name);
  private readonly handlers = new Map<keyof DomainEventMap, Handler<never>[]>();

  on<K extends keyof DomainEventMap>(event: K, handler: Handler<K>): void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler as Handler<never>);
    this.handlers.set(event, list);
  }

  async emit<K extends keyof DomainEventMap>(event: K, payload: DomainEventMap[K]): Promise<void> {
    for (const h of this.handlers.get(event) ?? []) {
      try {
        await (h as Handler<K>)(payload);
      } catch (err) {
        this.logger.error(`Handler for ${String(event)} failed: ${(err as Error).message}`, (err as Error).stack);
      }
    }
  }
}
