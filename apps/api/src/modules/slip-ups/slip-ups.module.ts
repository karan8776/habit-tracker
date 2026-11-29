import { Module } from '@nestjs/common';
import { HabitsModule } from '../habits/habits.module.js';
import { PlansModule } from '../plans/plans.module.js';
import { SlipUpsController } from './slip-ups.controller.js';
import { SlipUpsRepository } from './slip-ups.repository.js';
import { SlipUpsService } from './slip-ups.service.js';

/** `/slip-ups` (Module 3: Slip-up Planner). */
@Module({
  imports: [HabitsModule, PlansModule],
  controllers: [SlipUpsController],
  providers: [SlipUpsService, SlipUpsRepository],
})
export class SlipUpsModule {}
