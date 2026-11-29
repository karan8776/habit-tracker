import { Module } from '@nestjs/common';
import { IdentitiesModule } from '../identities/identities.module.js';
import { HabitsController } from './habits.controller.js';
import { HabitsRepository } from './habits.repository.js';
import { HabitsService } from './habits.service.js';

/** `/habits` (Module 1: Habit Designer). */
@Module({
  imports: [IdentitiesModule],
  controllers: [HabitsController],
  providers: [HabitsService, HabitsRepository],
  exports: [HabitsRepository],
})
export class HabitsModule {}
