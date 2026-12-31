import { Module } from '@nestjs/common';
import { HealthController } from './health.controller.js';
import { InternalJobsController } from './internal-jobs.controller.js';

@Module({ controllers: [HealthController, InternalJobsController] })
export class HealthModule {}
