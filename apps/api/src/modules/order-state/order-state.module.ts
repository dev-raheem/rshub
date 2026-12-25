import { Global, Module } from '@nestjs/common';
import { CommissionSnapshotService } from './commission-snapshot.service.js';
import { OrderStateService } from './order-state.service.js';

/** Global: every module that changes order/shipment status must go through OrderStateService. */
@Global()
@Module({ providers: [OrderStateService, CommissionSnapshotService], exports: [OrderStateService, CommissionSnapshotService] })
export class OrderStateModule {}
