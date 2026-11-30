import { zodResolver } from '@hookform/resolvers/zod';
import { LoginRequestSchema } from '@habit/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useSearchParams } from 'react-router';
import { Link } from '../../components/Link';
import { useOnline } from '../../api/online';
import { type SignedOutReason, useAuth } from '../../app/auth/auth-context';
import { Button } from '../../components/Button';
import { Notice } from '../../components/Notice';
import { TextField } from '../../components/TextField';
import { authErrorMessage } from './auth-errors';
import { AuthLayout, AuthSubmit } from './AuthLayout';

const LoginFormSchema = LoginRequestSchema.pick({ email: true, password: true });

const REASONS: Record<SignedOutReason, { tone: 'info' | 'warning'; text: string }> = {
  ended: {
    tone: 'warning',
    text: 'This device was signed out. Log in again to continue. Changes you made here are kept and will sync.',
  },
  'logged-out': { tone: 'info', text: 'You’re logged out.' },
  deleted: { tone: 'info', text: 'Your account and all of its data were deleted.' },
  offline: { tone: 'warning', text: 'You’re offline. Logging in needs a connection.' },
};

export function LoginPage() {
  const { state, login } = useAuth();
  const online = useOnline();
  const [params] = useSearchParams();
  const [error, setError] = useState<string>();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(LoginFormSchema),
    defaultValues: { email: '', password: '' },
  });

  const reason = state.status === 'unauthenticated' ? state.reason : undefined;
  const signupLink = params.get('next') ? `/signup?${params.toString()}` : '/signup';

  // On success the auth state changes and <GuestOnly> moves on to the app (or `?next=`).
  const onSubmit = handleSubmit(async (values) => {
    setError(undefined);
    try {
      await login(values);
    } catch (failure) {
      setError(authErrorMessage(failure, 'log-in'));
    }
  });

  return (
    <AuthLayout
      title="Log in"
      subtitle="Your habits, on every device."
      footer={
        <>
          New here?{' '}
          <Link
            to={signupLink}
            className="press font-medium text-brand underline-offset-4 hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
        {params.get('reset') === '1' && !error && (
          <Notice tone="info">Your password was changed. Log in with the new one.</Notice>
        )}
        {reason && !error && <Notice tone={REASONS[reason].tone}>{REASONS[reason].text}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}

        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          enterKeyHint="next"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          error={errors.email?.message}
          {...register('email')}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          enterKeyHint="go"
          error={errors.password?.message}
          {...register('password')}
        />
        <Link
          to="/forgot-password"
          className="press -mt-2 self-start py-2 text-sm font-medium text-brand underline-offset-4 hover:underline"
        >
          Forgot password?
        </Link>

        <AuthSubmit>
          <Button type="submit" busy={isSubmitting} disabled={!online}>
            Log in
          </Button>
          {!online && <p className="text-center text-sm text-ink-muted">Available when online</p>}
        </AuthSubmit>
      </form>
    </AuthLayout>
  );
}
