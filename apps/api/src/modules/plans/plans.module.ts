import { Module } from '@nestjs/common';
import { HabitsModule } from '../habits/habits.module.js';
import { PlansController } from './plans.controller.js';
import { PlansRepository } from './plans.repository.js';
import { PlansService } from './plans.service.js';

/** `/plans` and `/habits/:habitId/plans` (Module 3: Slip-up Planner). Slip-ups use its repository. */
@Module({
  imports: [HabitsModule],
  controllers: [PlansController],
  providers: [PlansService, PlansRepository],
  exports: [PlansRepository],
})
export class PlansModule {}
