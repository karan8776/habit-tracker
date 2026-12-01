import { Module } from '@nestjs/common';
import { ScorecardController } from './scorecard.controller.js';
import { ScorecardRepository } from './scorecard.repository.js';
import { ScorecardService } from './scorecard.service.js';

/** `/scorecard`: the Habits Scorecard awareness exercise (Phase 7). */
@Module({
  controllers: [ScorecardController],
  providers: [ScorecardService, ScorecardRepository],
})
export class ScorecardModule {}
