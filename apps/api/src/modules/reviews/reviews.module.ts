import { Module } from '@nestjs/common';
import { EntriesRepository } from '../entries/entries.repository.js';
import { HabitsModule } from '../habits/habits.module.js';
import { SlipUpsRepository } from '../slip-ups/slip-ups.repository.js';
import { SettingsRepository } from '../users/settings.repository.js';
import { ReviewsController } from './reviews.controller.js';
import { ReviewsRepository } from './reviews.repository.js';
import { ReviewsService } from './reviews.service.js';

/**
 * `/reviews` (Module 4: Weekly Review). Reads habits, entries and slip-ups through their own
 * repositories (registered here directly, like `EntriesModule` and `SlipUpsModule` do for their
 * own use: each needs only `PrismaService`, which is global).
 */
@Module({
  imports: [HabitsModule],
  controllers: [ReviewsController],
  providers: [
    ReviewsService,
    ReviewsRepository,
    EntriesRepository,
    SlipUpsRepository,
    SettingsRepository,
  ],
})
export class ReviewsModule {}
