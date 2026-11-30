import { type ReactNode, useEffect, useState } from 'react';
import { Link } from '../../components/Link';
import { BrandMark } from '../../components/icons';
import { StepFlow } from '../../components/StepFlow';
import { markWelcomeSeen } from '../../lib/welcome';
import { useAppNavigate } from '../../lib/useAppNavigate';

interface Card {
  id: 'identity' | 'laws' | 'twice';
  title: string;
  description: string;
  body: ReactNode;
}

/** The three ideas of the book that the app is built on (docs/04-ux-and-navigation.md Flow A). */
const CARDS: readonly Card[] = [
  {
    id: 'identity',
    title: 'Identity',
    description: 'Build a system, not just goals.',
    body: (
      <>
        <p>
          Goals say what you want. Your <strong>identity</strong> says who you’re becoming: “I am a
          reader”, “I am someone who moves every day”.
        </p>
        <p>
          Every time you do a habit it’s a <strong>vote</strong> for that person. You don’t need a
          perfect day, only more votes than not.
        </p>
      </>
    ),
  },
  {
    id: 'laws',
    title: 'Four Laws',
    description: 'Design the habit so it’s easy to do.',
    body: (
      <>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Make it obvious:</strong> decide when and where.
          </li>
          <li>
            <strong>Make it attractive:</strong> pair it with something you enjoy.
          </li>
          <li>
            <strong>Make it easy:</strong> start with a 2-minute version.
          </li>
          <li>
            <strong>Make it satisfying:</strong> feel the win straight away.
          </li>
        </ul>
        <p>The Habit Designer walks you through all four.</p>
      </>
    ),
  },
  {
    id: 'twice',
    title: 'Never miss twice',
    description: 'Missing once is an accident. Twice starts a new habit.',
    body: (
      <>
        <p>
          Everyone slips. What matters is getting back the very next day, even with the 2-minute
          version.
        </p>
        <p>
          We won’t shame you for a miss. We’ll help you bounce back, and plan for what got in the
          way.
        </p>
      </>
    ),
  },
];

/**
 * First launch (docs/04-ux-and-navigation.md Flow A, step 1): three short cards, then Sign up.
 * Signed-out only. A device that has seen it, or been to Log in or Sign up, goes straight to Log in.
 */
export function WelcomePage() {
  const navigate = useAppNavigate();
  const [index, setIndex] = useState(0);

  useEffect(() => markWelcomeSeen(), []);

  const card = CARDS[index]!;
  const last = index === CARDS.length - 1;

  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 pt-[max(2.5rem,env(safe-area-inset-top))] pb-6"
    >
      <title>Welcome · Habit Tracker</title>
      <div className="flex flex-col items-center text-center">
        <BrandMark className="size-16 drop-shadow-sm" />
        <h1 className="mt-3 text-title-1">Welcome to Habit Tracker</h1>
      </div>

      <StepFlow
        label="Welcome cards"
        steps={CARDS.map(({ id, title }) => ({ id, title }))}
        step={card.id}
        description={card.description}
        onBack={() => setIndex((value) => Math.max(0, value - 1))}
        onNext={() => (last ? void navigate('/signup') : setIndex((value) => value + 1))}
        nextLabel={last ? 'Create account' : 'Next'}
      >
        <div className="flex flex-col gap-3 text-ink-muted">{card.body}</div>
      </StepFlow>

      <p className="text-center text-sm text-ink-muted">
        Already have an account?{' '}
        <Link
          to="/login"
          className="press font-medium text-brand underline-offset-4 hover:underline"
        >
          Log in
        </Link>
      </p>
    </main>
  );
}
