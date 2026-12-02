import { Module } from '@nestjs/common';
import { EnvironmentController } from './environment.controller.js';
import { EnvironmentRepository } from './environment.repository.js';
import { EnvironmentService } from './environment.service.js';

/** `/environment`: the Environment audit awareness exercise (Phase 7). */
@Module({
  controllers: [EnvironmentController],
  providers: [EnvironmentService, EnvironmentRepository],
})
export class EnvironmentModule {}
