import { Module } from '@nestjs/common';
import { SyncController } from './sync.controller.js';
import { SyncRepository } from './sync.repository.js';
import { SyncService } from './sync.service.js';

/** `/sync/pull`: full offline-first sync, one request for everything that changed (Phase 8). */
@Module({
  controllers: [SyncController],
  providers: [SyncService, SyncRepository],
})
export class SyncModule {}
