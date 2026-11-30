import { zodResolver } from '@hookform/resolvers/zod';
import { ForgotPasswordRequestSchema } from '@habit/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useOnline } from '../../api/online';
import { forgotPassword } from '../../api/auth';
import { Button } from '../../components/Button';
import { Link } from '../../components/Link';
import { Notice } from '../../components/Notice';
import { TextField } from '../../components/TextField';
import { authErrorMessage } from './auth-errors';
import { AuthLayout, AuthSubmit } from './AuthLayout';

/**
 * Asks for a reset link. The confirmation is the same for every address: the API never says
 * whether an account exists, and neither does this screen.
 */
export function ForgotPasswordPage() {
  const online = useOnline();
  const [sentTo, setSentTo] = useState<string>();
  const [error, setError] = useState<string>();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(ForgotPasswordRequestSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setError(undefined);
    try {
      await forgotPassword(values);
      setSentTo(values.email);
    } catch (failure) {
      setError(authErrorMessage(failure, 'reset-password'));
    }
  });

  return (
    <AuthLayout
      title="Forgot password"
      subtitle="Enter your email and we’ll send you a link to choose a new password."
      footer={
        <Link
          to="/login"
          className="press font-medium text-brand underline-offset-4 hover:underline"
        >
          Back to log in
        </Link>
      }
    >
      {sentTo ? (
        <div className="flex flex-col gap-4">
          <Notice tone="info">
            If <strong>{sentTo}</strong> has an account, a link is on its way. It works once and
            expires in an hour. Check your spam folder if you don’t see it.
          </Notice>
          <Button variant="secondary" onClick={() => setSentTo(undefined)}>
            Use another email
          </Button>
        </div>
      ) : (
        <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
          {error && <Notice tone="error">{error}</Notice>}
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            inputMode="email"
            enterKeyHint="send"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            error={errors.email?.message}
            {...register('email')}
          />
          <AuthSubmit>
            <Button type="submit" busy={isSubmitting} disabled={!online}>
              Send reset link
            </Button>
            {!online && <p className="text-center text-sm text-ink-muted">Available when online</p>}
          </AuthSubmit>
        </form>
      )}
    </AuthLayout>
  );
}
