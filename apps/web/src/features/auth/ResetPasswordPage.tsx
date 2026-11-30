import { zodResolver } from '@hookform/resolvers/zod';
import { ErrorCode, NewPasswordSchema } from '@habit/shared';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useSearchParams } from 'react-router';
import { z } from 'zod';
import { resetPassword } from '../../api/auth';
import { ApiError } from '../../api/client';
import { useOnline } from '../../api/online';
import { useAuth } from '../../app/auth/auth-context';
import { Button } from '../../components/Button';
import { Link } from '../../components/Link';
import { Notice } from '../../components/Notice';
import { TextField } from '../../components/TextField';
import { useAppNavigate } from '../../lib/useAppNavigate';
import { authErrorMessage } from './auth-errors';
import { AuthLayout, AuthSubmit } from './AuthLayout';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';

const ResetFormSchema = z.object({ newPassword: NewPasswordSchema });

/**
 * Where the emailed link lands (`/reset-password?token=…`). A new password signs out every device,
 * this one included, so it ends at Log in.
 */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token')?.trim() ?? '';
  const { state, logout } = useAuth();
  const navigate = useAppNavigate();
  const online = useOnline();
  const [error, setError] = useState<{ message: string; linkProblem: boolean }>();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(ResetFormSchema), defaultValues: { newPassword: '' } });
  const newPassword = useWatch({ control, name: 'newPassword' });

  const onSubmit = handleSubmit(async (values) => {
    setError(undefined);
    try {
      await resetPassword({ token, newPassword: values.newPassword });
    } catch (failure) {
      const linkProblem =
        failure instanceof ApiError && failure.code === ErrorCode.InvalidResetToken;
      setError({ message: authErrorMessage(failure, 'reset-password'), linkProblem });
      return;
    }
    // The server ended every session. Forget this device's too, so Log in doesn't bounce to the app.
    if (state.status === 'authenticated') await logout().catch(() => undefined);
    void navigate('/login?reset=1', { replace: true });
  });

  if (!token) {
    return (
      <AuthLayout
        title="Reset password"
        subtitle="This link is incomplete."
        footer={<BackToLogin />}
      >
        <Notice tone="warning">
          Open the link from the email exactly as it was sent, or{' '}
          <Link
            to="/forgot-password"
            className="font-medium text-brand underline underline-offset-4"
          >
            ask for a new one
          </Link>
          .
        </Notice>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="You’ll be signed out everywhere, then log in with the new password."
      footer={<BackToLogin />}
    >
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
        {error && (
          <Notice tone="error">
            {error.message}{' '}
            {error.linkProblem && (
              <Link
                to="/forgot-password"
                className="font-medium text-brand underline underline-offset-4"
              >
                Get a new link
              </Link>
            )}
          </Notice>
        )}
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          enterKeyHint="go"
          error={errors.newPassword?.message}
          hint={<PasswordStrengthMeter password={newPassword} />}
          {...register('newPassword')}
        />
        <AuthSubmit>
          <Button type="submit" busy={isSubmitting} disabled={!online}>
            Change password
          </Button>
          {!online && <p className="text-center text-sm text-ink-muted">Available when online</p>}
        </AuthSubmit>
      </form>
    </AuthLayout>
  );
}

function BackToLogin() {
  return (
    <Link to="/login" className="press font-medium text-brand underline-offset-4 hover:underline">
      Back to log in
    </Link>
  );
}
