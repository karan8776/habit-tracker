import { ComingSoon } from '../../components/ComingSoon';
import { PageHeader } from '../../components/PageHeader';

const LAWS = [
  ['Make it obvious', 'I will [behavior] at [time] in [location].'],
  ['Make it attractive', 'Pair it with something you enjoy.'],
  ['Make it easy', 'Start with a 2-minute version.'],
  ['Make it satisfying', 'Reward yourself straight away.'],
] as const;

export function HabitsPage() {
  return (
    <>
      <PageHeader title="Habits">
        <p>Build a system, not just goals: every habit starts from who you want to become.</p>
      </PageHeader>

      <ComingSoon phase={2} title="Design habits with the Four Laws">
        <p>A guided designer turns an identity into well-designed habits:</p>
        <ol className="grid gap-2 pt-1 sm:grid-cols-2">
          {LAWS.map(([law, hint], index) => (
            <li key={law} className="rounded-xl bg-surface-muted p-3">
              <span className="block font-medium text-ink">
                {index + 1}. {law}
              </span>
              {hint}
            </li>
          ))}
        </ol>
      </ComingSoon>
    </>
  );
}
