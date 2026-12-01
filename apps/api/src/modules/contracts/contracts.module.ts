import { Module } from '@nestjs/common';
import { ContractsController } from './contracts.controller.js';
import { ContractsRepository } from './contracts.repository.js';
import { ContractsService } from './contracts.service.js';

/** `/contracts` and `/habits/:habitId/contract`: the habit contract (Phase 7). */
@Module({
  controllers: [ContractsController],
  providers: [ContractsService, ContractsRepository],
})
export class ContractsModule {}
