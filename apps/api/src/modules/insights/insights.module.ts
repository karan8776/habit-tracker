import { Module } from '@nestjs/common';
import { EntriesRepository } from '../entries/entries.repository.js';
import { HabitsModule } from '../habits/habits.module.js';
import { PlansRepository } from '../plans/plans.repository.js';
import { SlipUpsRepository } from '../slip-ups/slip-ups.repository.js';
import { SettingsRepository } from '../users/settings.repository.js';
import { InsightsController } from './insights.controller.js';
import { InsightsService } from './insights.service.js';

/** `/insights`: the read-only Insights dashboard (Phase 7). */
@Module({
  imports: [HabitsModule],
  controllers: [InsightsController],
  providers: [
    InsightsService,
    EntriesRepository,
    SlipUpsRepository,
    PlansRepository,
    SettingsRepository,
  ],
})
export class InsightsModule {}
