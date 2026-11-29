import { zodResolver } from '@hookform/resolvers/zod';
import {
  ChangePasswordRequestSchema,
  DisplayNameSchema,
  EmailSchema,
  ErrorCode,
  type UpdateProfileRequest,
  UpdateProfileRequestSchema,
} from '@habit/shared';
import { AnimatePresence } from 'motion/react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { useChangePassword, useProfile, useUpdateProfile } from '../../api/account';
import type { RememberedAccount } from '../../api/auth-session';
import { ApiError } from '../../api/client';
import { useOnline } from '../../api/online';
import { useOutboxState } from '../../api/sync/outbox-context';
import { useAuth, useCurrentAccount } from '../../app/auth/auth-context';
import { ActionSheet } from '../../components/ActionSheet';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { LogOutIcon } from '../../components/icons';
import { Notice } from '../../components/Notice';
import { TextField } from '../../components/TextField';
import { PasswordStrengthMeter } from '../auth/PasswordStrengthMeter';
import { applyFieldErrors, serverErrorMessage } from './form-errors';

type Mode = 'view' | 'profile' | 'password';

/** Name, email, password and log out (docs/04-ux-and-navigation.md §2.7). */
export function AccountSection() {
  const remembered = useCurrentAccount();
  const profile = useProfile();
  const user: RememberedAccount = profile.data ?? remembered;
  const online = useOnline();
  const [mode, setMode] = useState<Mode>('view');
  const [saved, setSaved] = useState<string>();

  const done = (message: string) => {
    setSaved(message);
    setMode('view');
  };
  const open = (next: Mode) => {
    setSaved(undefined);
    setMode(next);
  };

  return (
    <Card title="Account">
      {mode === 'profile' && (
        <ProfileForm user={user} onSaved={done} onCancel={() => setMode('view')} />
      )}
      {mode === 'password' && <PasswordForm onSaved={done} onCancel={() => setMode('view')} />}
      {mode === 'view' && (
        <div className="flex flex-col gap-4">
          {saved && <Notice tone="success">{saved}</Notice>}
          <dl className="grid gap-3 text-sm sm:grid-cols-[8rem_1fr]">
            <dt className="text-ink-muted">Name</dt>
            <dd className="font-medium">
              {user.name ?? <span className="text-ink-muted">Not set</span>}
            </dd>
            <dt className="text-ink-muted">Email</dt>
            <dd className="font-medium break-all">{user.email}</dd>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={!online} onClick={() => open('profile')}>
              Edit profile
            </Button>
            <Button variant="secondary" disabled={!online} onClick={() => open('password')}>
              Change password
            </Button>
            <LogoutButton />
          </div>
          {!online && <p className="text-sm text-ink-muted">Available when online</p>}
        </div>
      )}
    </Card>
  );
}

function LogoutButton() {
  const { logout } = useAuth();
  const { entries } = useOutboxState();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const waiting = entries.length;

  const run = async () => {
    setConfirming(false);
    setBusy(true);
    await logout();
  };

  return (
    <>
      <Button
        variant="ghost"
        busy={busy}
        onClick={() => (waiting > 0 ? setConfirming(true) : void run())}
      >
        Log out
      </Button>
      <AnimatePresence>
        {confirming && (
          <ActionSheet
            key="log-out"
            title="Log out?"
            description={`${waiting === 1 ? '1 change hasn’t' : `${waiting} changes haven’t`} synced yet. Logging out deletes ${waiting === 1 ? 'it' : 'them'} from this device.`}
            actions={[
              {
                label: 'Log out anyway',
                icon: <LogOutIcon />,
                destructive: true,
                onSelect: () => void run(),
              },
            ]}
            onClose={() => setConfirming(false)}
          />
        )}
      </AnimatePresence>
    </>
  );
}

/** An empty name clears it. */
const ProfileFormSchema = z.object({
  name: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    DisplayNameSchema.nullable(),
  ),
  email: EmailSchema,
  currentPassword: z.string(),
});

function ProfileForm({
  user,
  onSaved,
  onCancel,
}: {
  user: RememberedAccount;
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const update = useUpdateProfile();
  const [error, setError] = useState<string>();
  const {
    register,
    handleSubmit,
    control,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(ProfileFormSchema),
    defaultValues: { name: user.name ?? '', email: user.email, currentPassword: '' },
  });
  const email = useWatch({ control, name: 'email' });
  const emailChanged = email.trim().toLowerCase() !== user.email.toLowerCase();

  const onSubmit = handleSubmit(async ({ name, email, currentPassword }) => {
    setError(undefined);
    const changes: UpdateProfileRequest = {
      ...(name !== user.name && { name }),
      ...(emailChanged && { email, currentPassword }),
    };
    if (Object.keys(changes).length === 0) return onCancel();

    // The same rules the API applies (e.g. the password is needed to change the email).
    const checked = UpdateProfileRequestSchema.safeParse(changes);
    if (!checked.success) {
      for (const issue of checked.error.issues) {
        const field = issue.path[0];
        if (field === 'name' || field === 'email' || field === 'currentPassword') {
          setFieldError(field, { message: issue.message });
        }
      }
      return;
    }

    try {
      await update.mutateAsync(checked.data);
      onSaved('Profile saved.');
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === ErrorCode.AlreadyExists) {
        setFieldError('email', { message: 'An account with this email already exists.' });
      } else if (!applyFieldErrors(failure, setFieldError, ['name', 'email', 'currentPassword'])) {
        setError(serverErrorMessage(failure));
      }
    }
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
      {error && <Notice tone="error">{error}</Notice>}
      <TextField
        label="Name"
        autoComplete="name"
        error={errors.name?.message}
        {...register('name')}
      />
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email')}
      />
      {emailChanged && (
        <TextField
          label="Current password"
          type="password"
          autoComplete="current-password"
          hint="Needed to change your email."
          error={errors.currentPassword?.message}
          {...register('currentPassword')}
        />
      )}
      <div className="flex gap-2">
        <Button type="submit" busy={isSubmitting}>
          Save
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function PasswordForm({
  onSaved,
  onCancel,
}: {
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const change = useChangePassword();
  const [error, setError] = useState<string>();
  const {
    register,
    handleSubmit,
    control,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(ChangePasswordRequestSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });
  const newPassword = useWatch({ control, name: 'newPassword' });

  const onSubmit = handleSubmit(async (values) => {
    setError(undefined);
    try {
      await change.mutateAsync(values);
      onSaved('Password changed. Your other devices were signed out.');
    } catch (failure) {
      if (!applyFieldErrors(failure, setFieldError, ['currentPassword', 'newPassword'])) {
        setError(serverErrorMessage(failure));
      }
    }
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
      {error && <Notice tone="error">{error}</Notice>}
      <TextField
        label="Current password"
        type="password"
        autoComplete="current-password"
        error={errors.currentPassword?.message}
        {...register('currentPassword')}
      />
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        error={errors.newPassword?.message}
        hint={<PasswordStrengthMeter password={newPassword} />}
        {...register('newPassword')}
      />
      <p className="text-sm text-ink-muted">Your other devices will be signed out.</p>
      <div className="flex gap-2">
        <Button type="submit" busy={isSubmitting}>
          Change password
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
