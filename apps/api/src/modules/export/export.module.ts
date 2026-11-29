import { Module } from '@nestjs/common';
import { ExportController } from './export.controller.js';
import { ExportRepository } from './export.repository.js';
import { ExportService } from './export.service.js';

/** `GET /export` and `POST /import` (data portability). */
@Module({
  controllers: [ExportController],
  providers: [ExportService, ExportRepository],
})
export class ExportModule {}
