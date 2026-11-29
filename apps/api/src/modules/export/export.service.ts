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
import { toExportedPlan } from '../plans/plans.mapper.js';
import { toSlipUpResponse } from '../slip-ups/slip-ups.mapper.js';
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
    const { user, settings, identities, habits, entries, obstaclePlans, slipUps } = snapshot;
    return {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: now.toISOString(),
      account: { email: user.email, name: user.name },
      ...(settings && { settings: withoutTimestamp(toSettingsResponse(settings)) }),
      identities: identities.map(toIdentityResponse),
      habits: habits.map(toHabitResponse),
      entries: entries.map(toEntryResponse),
      obstaclePlans: obstaclePlans.map(toExportedPlan),
      slipUps: slipUps.map(toSlipUpResponse),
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

/** Check-ins and slip-ups can't be on a day that hasn't started anywhere yet. */
function futureEntries(file: ExportFile, now: Date): RuleIssue[] {
  const latest = latestToday(now);
  const future = (list: 'entries' | 'slipUps', records: readonly { date: string }[]) =>
    records.flatMap((record, index) =>
      compareLocalDates(record.date, latest) > 0
        ? [{ path: [list, index, 'date'], message: CHECK_IN_IN_FUTURE }]
        : [],
    );
  return [...future('entries', file.entries), ...future('slipUps', file.slipUps)];
}
