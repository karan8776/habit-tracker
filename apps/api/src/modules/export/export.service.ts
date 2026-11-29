import { Injectable } from '@nestjs/common';
import {
  CHECK_IN_IN_FUTURE,
  compareLocalDates,
  EXPORT_FORMAT,
  EXPORT_VERSION,
  type ExportFile,
  exportFileIssues,
  type ImportMode,
  type ImportResult,
  type RuleIssue,
} from '@habit/shared';
import { latestToday, recordNotFound, ruleViolation } from '../../common/records/errors.js';
import { toEntryResponse } from '../entries/entries.mapper.js';
import { toHabitResponse } from '../habits/habits.mapper.js';
import { toIdentityResponse } from '../identities/identities.mapper.js';
import { toSettingsResponse } from '../users/users.mapper.js';
import { ExportRepository } from './export.repository.js';

/**
 * Data portability (docs/06-api-and-sync.md §2.8): the user's data as one JSON file, and
 * restoring it. Records are written exactly as exported (ids, versions, timestamps), so
 * export → wipe → import gives back identical data.
 */
@Injectable()
export class ExportService {
  constructor(private readonly data: ExportRepository) {}

  async exportFile(userId: string, now = new Date()): Promise<ExportFile> {
    const snapshot = await this.data.snapshot(userId);
    if (!snapshot) throw recordNotFound('Account');
    const { user, settings, identities, habits, entries } = snapshot;
    return {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: now.toISOString(),
      account: { email: user.email, name: user.name },
      ...(settings && { settings: withoutTimestamp(toSettingsResponse(settings)) }),
      identities: identities.map(toIdentityResponse),
      habits: habits.map(toHabitResponse),
      entries: entries.map(toEntryResponse),
    };
  }

  /** Validates the whole file first (400 with every issue), then imports it in one transaction. */
  async importFile(
    userId: string,
    file: ExportFile,
    mode: ImportMode,
    now = new Date(),
  ): Promise<ImportResult> {
    const issues = [...exportFileIssues(file), ...futureEntries(file, now)];
    if (issues.length > 0) throw ruleViolation(issues);
    return { mode, ...(await this.data.importData(userId, file, mode)) };
  }
}

function withoutTimestamp<T extends { updatedAt: string }>({ updatedAt: _, ...rest }: T) {
  return rest;
}

function futureEntries(file: ExportFile, now: Date): RuleIssue[] {
  const latest = latestToday(now);
  return file.entries.flatMap((entry, index) =>
    compareLocalDates(entry.date, latest) > 0
      ? [{ path: ['entries', index, 'date'], message: CHECK_IN_IN_FUTURE }]
      : [],
  );
}
