import { zodResolver } from '@hookform/resolvers/zod';
import { DeleteAccountRequestSchema } from '@habit/shared';
import { AnimatePresence } from 'motion/react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useDeleteAccount } from '../../api/account';
import { useOnline } from '../../api/online';
import { useAuth } from '../../app/auth/auth-context';
import { ActionBar } from '../../components/ActionBar';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Notice } from '../../components/Notice';
import { Sheet } from '../../components/Sheet';
import { TextField } from '../../components/TextField';
import { applyFieldErrors, serverErrorMessage } from './form-errors';

/**
 * `DELETE /me`: removes the account and all of its data, after confirming with the password in a
 * sheet.
 */
export function DeleteAccountSection() {
  const { accountDeleted } = useAuth();
  const remove = useDeleteAccount();
  const online = useOnline();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const {
    register,
    handleSubmit,
    reset,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(DeleteAccountRequestSchema),
    defaultValues: { password: '' },
  });

  const onSubmit = handleSubmit(async ({ password }) => {
    setError(undefined);
    try {
      await remove.mutateAsync(password);
      await accountDeleted();
    } catch (failure) {
      if (!applyFieldErrors(failure, setFieldError, ['password'])) {
        setError(serverErrorMessage(failure));
      }
    }
  });

  const cancel = () => {
    reset();
    setError(undefined);
    setConfirming(false);
  };

  return (
    <Card
      title="Delete account"
      description="Permanently deletes your account and everything in it (habits, check-ins, reviews) from every device. This can’t be undone."
    >
      <Button variant="secondary" disabled={!online} onClick={() => setConfirming(true)}>
        Delete account…
      </Button>
      {!online && <p className="mt-2 text-sm text-ink-muted">Available when online</p>}

      {/* The confirmation needs the password, so it's a sheet with a form (not an action sheet). */}
      <AnimatePresence>
        {confirming && (
          <Sheet
            key="delete-account"
            title="Delete your account?"
            description="Your account and everything in it (habits, check-ins, reviews) are deleted from every device. This can’t be undone."
            onClose={cancel}
          >
            <form
              noValidate
              onSubmit={(event) => void onSubmit(event)}
              className="flex flex-col gap-4"
            >
              {error && <Notice tone="error">{error}</Notice>}
              <TextField
                label="Enter your password to confirm"
                type="password"
                autoComplete="current-password"
                error={errors.password?.message}
                {...register('password')}
              />
              {!online && <p className="text-sm text-ink-muted">Available when online</p>}
              <ActionBar>
                <Button variant="ghost" onClick={cancel}>
                  Cancel
                </Button>
                <Button type="submit" variant="danger" busy={isSubmitting} disabled={!online}>
                  Delete my account
                </Button>
              </ActionBar>
            </form>
          </Sheet>
        )}
      </AnimatePresence>
    </Card>
  );
}
