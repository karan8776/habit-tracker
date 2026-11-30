import type { Habit, Measure, Schedule, Weekday } from '@habit/shared';
import { useId, useState } from 'react';
import { ActionBar } from '../../components/ActionBar';
import { Button } from '../../components/Button';
import { ChoiceGroup } from '../../components/ChoiceGroup';
import { Sheet } from '../../components/Sheet';
import { TextField } from '../../components/TextField';
import { weekdayNames } from '../../lib/format';
import {
  suggestedLevelUpMeasure,
  suggestedScaleDownMeasure,
  suggestedScaleDownSchedule,
} from './level-suggestions';

export interface LevelChangeResult {
  measure?: Measure;
  schedule?: Schedule;
  fullVersion?: string | null;
}

interface LevelChangeDialogProps {
  habit: Habit;
  decision: 'level-up' | 'scale-down';
  weekStartsOn: Weekday;
  /** The decision's current pick, if any (reopening to fine-tune it). */
  value: LevelChangeResult;
  onSave: (result: LevelChangeResult) => void;
  onClose: () => void;
}

/**
 * "Opens a small dialog to set the new target… and the full version text" (level up) or "a
 * smaller target, fewer days, or both" (scale down) — docs/modules/04-weekly-review.md §4. The
 * measure's *type* can't change here (`MEASURE_TYPE_LOCKED`): a `check` habit has no number to
 * move, so level-up only offers the full-version text, and scale-down only its schedule.
 */
export function LevelChangeDialog({
  habit,
  decision,
  weekStartsOn,
  value,
  onSave,
  onClose,
}: LevelChangeDialogProps) {
  const canChangeMeasure = habit.measure.type !== 'check';
  const suggestedMeasure =
    decision === 'level-up'
      ? suggestedLevelUpMeasure(habit.measure)
      : suggestedScaleDownMeasure(habit.measure);
  const suggestedSchedule =
    decision === 'scale-down' ? suggestedScaleDownSchedule(habit.schedule) : undefined;

  const [measure, setMeasure] = useState<Measure | undefined>(
    value.measure ?? (decision === 'level-up' ? suggestedMeasure : undefined),
  );
  const [changeSchedule, setChangeSchedule] = useState(
    decision === 'scale-down' && (value.schedule !== undefined || !canChangeMeasure),
  );
  const [schedule, setSchedule] = useState<Schedule>(
    value.schedule ?? suggestedSchedule ?? habit.schedule,
  );
  const [fullVersion, setFullVersion] = useState(value.fullVersion ?? habit.fullVersion ?? '');
  const changeMeasure = measure !== undefined;

  const nothingChosen = decision === 'scale-down' && !changeMeasure && !changeSchedule;

  const save = () => {
    if (decision === 'level-up') {
      onSave({ measure: measure ?? habit.measure, fullVersion: fullVersion.trim() || null });
    } else {
      onSave({
        measure: changeMeasure ? measure : undefined,
        schedule: changeSchedule ? schedule : undefined,
      });
    }
    onClose();
  };

  return (
    <Sheet
      title={decision === 'level-up' ? `Level up ${habit.name}` : `Scale down ${habit.name}`}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        {canChangeMeasure && decision === 'scale-down' && (
          <label className="press flex min-h-11 items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              checked={changeMeasure}
              onChange={(event) =>
                setMeasure(event.target.checked ? (suggestedMeasure ?? habit.measure) : undefined)
              }
              className="size-5 accent-brand"
            />
            A smaller target
          </label>
        )}
        {canChangeMeasure && (changeMeasure || decision === 'level-up') && measure && (
          <MeasureAmountField measure={measure} onChange={setMeasure} />
        )}

        {decision === 'level-up' && (
          <TextField
            label="Full version"
            placeholder="e.g. Run 3 km"
            maxLength={200}
            value={fullVersion}
            onChange={(event) => setFullVersion(event.target.value)}
          />
        )}

        {decision === 'scale-down' && (
          <>
            <label className="press flex min-h-11 items-center gap-3 text-sm font-medium">
              <input
                type="checkbox"
                checked={changeSchedule}
                onChange={(event) => setChangeSchedule(event.target.checked)}
                className="size-5 accent-brand"
              />
              Fewer days
            </label>
            {changeSchedule && (
              <ScheduleEditor
                schedule={schedule}
                weekStartsOn={weekStartsOn}
                onChange={setSchedule}
              />
            )}
            {nothingChosen && (
              <p className="text-sm text-danger">Choose a smaller target, fewer days, or both.</p>
            )}
          </>
        )}
      </div>
      <ActionBar>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={save} disabled={nothingChosen}>
          Save
        </Button>
      </ActionBar>
    </Sheet>
  );
}

function MeasureAmountField({
  measure,
  onChange,
}: {
  measure: Measure;
  onChange: (measure: Measure) => void;
}) {
  if (measure.type === 'count') {
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Target"
          type="number"
          inputMode="numeric"
          min={1}
          defaultValue={measure.target}
          onChange={(event) => {
            const target = event.target.valueAsNumber;
            if (Number.isFinite(target) && target >= 1) onChange({ ...measure, target });
          }}
        />
        <TextField label="Unit" value={measure.unit} disabled />
      </div>
    );
  }
  if (measure.type === 'duration') {
    return (
      <TextField
        label="Minutes"
        type="number"
        inputMode="numeric"
        min={1}
        max={1440}
        className="max-w-40"
        defaultValue={measure.targetMinutes}
        onChange={(event) => {
          const targetMinutes = event.target.valueAsNumber;
          if (Number.isFinite(targetMinutes) && targetMinutes >= 1) {
            onChange({ ...measure, targetMinutes });
          }
        }}
      />
    );
  }
  return null;
}

const SCHEDULE_OPTIONS = [
  { value: 'daily', label: 'Every day' },
  { value: 'specificDays', label: 'Specific days' },
  { value: 'timesPerWeek', label: 'Times a week' },
] as const;

function ScheduleEditor({
  schedule,
  weekStartsOn,
  onChange,
}: {
  schedule: Schedule;
  weekStartsOn: Weekday;
  onChange: (schedule: Schedule) => void;
}) {
  const names = weekdayNames();
  const order = Array.from({ length: 7 }, (_, i) => ((weekStartsOn + i) % 7) as Weekday);
  const timesId = useId();

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <ChoiceGroup
        legend="How often?"
        value={schedule.type}
        options={SCHEDULE_OPTIONS}
        onChange={(type) =>
          onChange(
            type === 'daily'
              ? { type: 'daily' }
              : type === 'specificDays'
                ? { type: 'specificDays', days: [weekStartsOn] }
                : { type: 'timesPerWeek', times: 3 },
          )
        }
      />
      {schedule.type === 'specificDays' && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">On these days</legend>
          <div className="flex flex-wrap gap-2">
            {order.map((day) => (
              <label
                key={day}
                className="press relative inline-flex size-11 cursor-pointer items-center justify-center rounded-full border border-line bg-surface text-sm font-medium has-checked:border-brand has-checked:bg-brand has-checked:text-on-brand"
              >
                <input
                  type="checkbox"
                  className="absolute inset-0 cursor-pointer appearance-none opacity-0"
                  checked={schedule.days.includes(day)}
                  onChange={(event) =>
                    onChange({
                      type: 'specificDays',
                      days: event.target.checked
                        ? [...schedule.days, day]
                        : schedule.days.filter((d) => d !== day),
                    })
                  }
                  aria-label={names[day]}
                />
                <span aria-hidden="true">{names[day]!.slice(0, 3)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {schedule.type === 'timesPerWeek' && (
        <TextField
          id={timesId}
          label="Times per week"
          type="number"
          inputMode="numeric"
          min={1}
          max={7}
          className="max-w-40"
          defaultValue={schedule.times}
          onChange={(event) => {
            const times = event.target.valueAsNumber;
            if (Number.isFinite(times) && times >= 1) onChange({ type: 'timesPerWeek', times });
          }}
        />
      )}
    </div>
  );
}
