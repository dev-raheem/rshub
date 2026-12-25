import { Global, Module } from '@nestjs/common';
import { InventoryService } from './inventory.service.js';

/** Global: stock changes are needed by catalog, orders, returns and admin modules. */
@Global()
@Module({ providers: [InventoryService], exports: [InventoryService] })
export class InventoryModule {}
