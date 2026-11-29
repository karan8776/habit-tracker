import { Module } from '@nestjs/common';
import { HabitsModule } from '../habits/habits.module.js';
import { EntriesController } from './entries.controller.js';
import { EntriesRepository } from './entries.repository.js';
import { EntriesService } from './entries.service.js';

/** `/entries` and `/habits/:habitId/entries/:date` (Module 2: Tracker). */
@Module({
  imports: [HabitsModule],
  controllers: [EntriesController],
  providers: [EntriesService, EntriesRepository],
})
export class EntriesModule {}
