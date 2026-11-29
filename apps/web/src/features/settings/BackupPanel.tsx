import {
  type ExportFile,
  ExportFileSchema,
  exportFileIssues,
  type ImportMode,
  type ImportResult,
  toLocalDate,
} from '@habit/shared';
import { type ChangeEvent, useId, useState } from 'react';
import { useOnline } from '../../api/online';
import { useOutboxState } from '../../api/sync/outbox-context';
import { useExportData, useImportData } from '../../api/tracker';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ChoiceGroup } from '../../components/ChoiceGroup';
import { Notice } from '../../components/Notice';
import { downloadJson } from '../../lib/download';
import { formatDate } from '../../lib/format';
import { serverErrorMessage } from './form-errors';

const MODES: { value: ImportMode; label: string }[] = [
  { value: 'merge', label: 'Add what’s missing' },
  { value: 'replace', label: 'Replace everything' },
];

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** "1 habit, 1 identity and 2 check-ins" (plans and slip-ups only when there are some). */
function summary({
  identities,
  habits,
  entries,
  obstaclePlans,
  slipUps,
}: ImportResult['imported']): string {
  const parts = [
    plural(habits, 'habit'),
    plural(identities, 'identity', 'identities'),
    plural(entries, 'check-in'),
    ...(obstaclePlans > 0 ? [plural(obstaclePlans, 'if-then plan')] : []),
    ...(slipUps > 0 ? [plural(slipUps, 'slip-up')] : []),
  ];
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

const total = (counts: ImportResult['imported']) =>
  Object.values(counts).reduce((sum, count) => sum + count, 0);

/** Reads a chosen file as an export, or says what's wrong with it. */
async function readExport(file: File): Promise<ExportFile> {
  let json: unknown;
  try {
    json = JSON.parse(await file.text());
  } catch {
    throw new Error('This file isn’t valid JSON.');
  }
  const parsed = ExportFileSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'This isn’t a Habit Tracker export file.');
  }
  const issues = exportFileIssues(parsed.data);
  if (issues[0]) throw new Error(`The file is damaged: ${issues[0].message}.`);
  return parsed.data;
}

/**
 * Settings → Your data (docs/modules/02-tracker.md §3.7): export everything as one JSON file, and
 * import it again. Online only: the server is the source of truth.
 */
export function BackupPanel() {
  const online = useOnline();
  const pending = useOutboxState().entries.length;
  const exportData = useExportData();
  const importData = useImportData();
  const inputId = useId();
  const [file, setFile] = useState<{ name: string; data: ExportFile }>();
  const [fileError, setFileError] = useState<string>();
  const [mode, setMode] = useState<ImportMode>('merge');
  const [result, setResult] = useState<ImportResult>();
  const [error, setError] = useState<string>();

  const exportFile = async () => {
    setError(undefined);
    try {
      const data = await exportData.mutateAsync();
      downloadJson(data, `habit-tracker-${toLocalDate()}.json`);
    } catch (failure) {
      setError(serverErrorMessage(failure));
    }
  };

  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    setFile(undefined);
    setFileError(undefined);
    setResult(undefined);
    if (!chosen) return;
    try {
      setFile({ name: chosen.name, data: await readExport(chosen) });
    } catch (failure) {
      setFileError(failure instanceof Error ? failure.message : 'This file can’t be read.');
    }
  };

  const importFile = async () => {
    if (!file) return;
    setError(undefined);
    try {
      setResult(await importData.mutateAsync({ file: file.data, mode }));
      setFile(undefined);
    } catch (failure) {
      setError(serverErrorMessage(failure));
    }
  };

  const blocked = !online || pending > 0;

  return (
    <Card
      title="Your data"
      description="Your data lives in your account and syncs to every device. Keep a copy, or move it to another account."
    >
      <div className="flex flex-col gap-5">
        {error && <Notice tone="error">{error}</Notice>}
        {result && (
          <Notice tone="success">
            Imported {summary(result.imported)}.
            {total(result.skipped) > 0 &&
              ` ${summary(result.skipped)} were already here and kept as they are.`}
          </Notice>
        )}

        <div>
          <Button
            variant="secondary"
            busy={exportData.isPending}
            disabled={!online}
            onClick={() => void exportFile()}
          >
            Export data
          </Button>
          <p className="mt-2 text-sm text-ink-muted">
            One JSON file with your identities, habits, check-ins, if-then plans, slip-ups and
            preferences.
          </p>
        </div>

        <div className="flex flex-col gap-3 border-t border-line pt-4">
          <label htmlFor={inputId} className="text-sm font-medium">
            Import a file
          </label>
          <input
            id={inputId}
            type="file"
            accept="application/json,.json"
            disabled={blocked}
            onChange={(event) => void chooseFile(event)}
            className="text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-line file:bg-surface file:px-4 file:font-semibold file:text-ink"
          />
          {fileError && <Notice tone="error">{fileError}</Notice>}
          {file && (
            <>
              <p className="text-sm">
                <span className="font-medium">{file.name}</span>: exported{' '}
                {formatDate(file.data.exportedAt)},{' '}
                {summary({
                  habits: file.data.habits.length,
                  identities: file.data.identities.length,
                  entries: file.data.entries.length,
                  obstaclePlans: file.data.obstaclePlans.length,
                  slipUps: file.data.slipUps.length,
                })}
                .
              </p>
              <ChoiceGroup
                legend="How to import it"
                value={mode}
                options={MODES}
                onChange={setMode}
              />
              <p className="text-sm text-ink-muted">
                {mode === 'merge'
                  ? 'Adds habits and check-ins you don’t have. Nothing already here changes.'
                  : 'Deletes the identities, habits, check-ins, plans and slip-ups in this account, then restores the file exactly, preferences included. This can’t be undone.'}
              </p>
              <div>
                <Button
                  variant={mode === 'replace' ? 'danger' : 'primary'}
                  busy={importData.isPending}
                  disabled={blocked}
                  onClick={() => void importFile()}
                >
                  {mode === 'replace' ? 'Replace my data' : 'Import'}
                </Button>
              </div>
            </>
          )}
        </div>
        {!online && <p className="text-sm text-ink-muted">Available when online</p>}
        {online && pending > 0 && (
          <p className="text-sm text-ink-muted">
            Import is available once your changes have synced.
          </p>
        )}
      </div>
    </Card>
  );
}
