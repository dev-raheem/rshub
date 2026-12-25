import { Global, Module } from '@nestjs/common';
import { PricingContextService } from './pricing-context.service.js';

@Global()
@Module({ providers: [PricingContextService], exports: [PricingContextService] })
export class PricingModule {}
