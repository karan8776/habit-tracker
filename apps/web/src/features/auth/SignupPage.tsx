import { zodResolver } from '@hookform/resolvers/zod';
import { DisplayNameSchema, EmailSchema, ErrorCode, NewPasswordSchema } from '@habit/shared';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useSearchParams } from 'react-router';
import { Link } from '../../components/Link';
import { z } from 'zod';
import { deviceTimeZone } from '../../api/auth';
import { ApiError } from '../../api/client';
import { useOnline } from '../../api/online';
import { useAuth } from '../../app/auth/auth-context';
import { Button } from '../../components/Button';
import { Notice } from '../../components/Notice';
import { TextField } from '../../components/TextField';
import { authErrorMessage } from './auth-errors';
import { AuthLayout, AuthSubmit } from './AuthLayout';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';

/** The same rules as the API (shared schemas). An empty name means "no name". */
const SignupFormSchema = z.object({
  name: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    DisplayNameSchema.optional(),
  ),
  email: EmailSchema,
  password: NewPasswordSchema,
});

export function SignupPage() {
  const { register: signUp } = useAuth();
  const online = useOnline();
  const [params] = useSearchParams();
  const [error, setError] = useState<{ message: string; emailTaken: boolean }>();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(SignupFormSchema),
    defaultValues: { name: '', email: '', password: '' },
  });

  const password = useWatch({ control, name: 'password' });
  const loginLink = params.get('next') ? `/login?${params.toString()}` : '/login';

  const onSubmit = handleSubmit(async (values) => {
    setError(undefined);
    try {
      await signUp(values);
    } catch (failure) {
      setError({
        message: authErrorMessage(failure, 'sign-up'),
        emailTaken: failure instanceof ApiError && failure.code === ErrorCode.AlreadyExists,
      });
    }
  });

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Build a system, not just goals. One account works on your phone and your laptop."
      footer={
        <>
          Already have an account?{' '}
          <Link
            to={loginLink}
            className="press font-medium text-brand underline-offset-4 hover:underline"
          >
            Log in
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
        {error && (
          <Notice tone="error">
            {error.message}{' '}
            {error.emailTaken && (
              <Link
                to={loginLink}
                className="press font-medium text-brand underline underline-offset-4"
              >
                Log in instead
              </Link>
            )}
          </Notice>
        )}

        <TextField
          label="Name (optional)"
          autoComplete="name"
          autoCapitalize="words"
          enterKeyHint="next"
          error={errors.name?.message}
          {...register('name')}
        />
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
          autoComplete="new-password"
          enterKeyHint="go"
          error={errors.password?.message}
          hint={<PasswordStrengthMeter password={password} />}
          {...register('password')}
        />

        <p className="text-sm text-ink-muted">
          Time zone: <span className="font-medium text-ink">{deviceTimeZone()}</span> (from this
          device). You can change it later in Settings.
        </p>

        <AuthSubmit>
          <Button type="submit" busy={isSubmitting} disabled={!online}>
            Create account
          </Button>
          {!online && <p className="text-center text-sm text-ink-muted">Available when online</p>}
        </AuthSubmit>
      </form>
    </AuthLayout>
  );
}
