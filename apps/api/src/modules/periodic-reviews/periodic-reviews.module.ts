import { Module } from '@nestjs/common';
import { EntriesRepository } from '../entries/entries.repository.js';
import { HabitsModule } from '../habits/habits.module.js';
import { IdentitiesRepository } from '../identities/identities.repository.js';
import { PlansRepository } from '../plans/plans.repository.js';
import { SlipUpsRepository } from '../slip-ups/slip-ups.repository.js';
import { SettingsRepository } from '../users/settings.repository.js';
import { PeriodicReviewsController } from './periodic-reviews.controller.js';
import { PeriodicReviewsRepository } from './periodic-reviews.repository.js';
import { PeriodicReviewsService } from './periodic-reviews.service.js';

/** `/periodic-reviews`: monthly and annual reviews, with the integrity report (Phase 7). */
@Module({
  imports: [HabitsModule],
  controllers: [PeriodicReviewsController],
  providers: [
    PeriodicReviewsService,
    PeriodicReviewsRepository,
    EntriesRepository,
    SlipUpsRepository,
    PlansRepository,
    IdentitiesRepository,
    SettingsRepository,
  ],
})
export class PeriodicReviewsModule {}
