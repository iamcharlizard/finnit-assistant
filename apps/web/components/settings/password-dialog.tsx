'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Eye, EyeOff, Lock } from 'lucide-react';

import {
  EMPTY_PASSWORD_FORM,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  setPassword,
  signInMethodErrorKey,
  validatePasswordForm,
  type PasswordForm,
  type PasswordFormField,
} from '@finnit/core/account/sign-in-methods';
import { Button } from '@finnit/ui/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { InputWithIcon } from '@finnit/ui/components/ui/input-with-icon';
import { toast } from '@finnit/ui/components/ui/toaster';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

const LIMITS = { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH };

type FieldErrors = Partial<Record<PasswordFormField, string>>;

/**
 * Ajustes → Cuenta: creates a password (accounts that sign in with Google
 * or Apple only) or changes it (asks for the current one). Open sessions
 * stay signed in; the layout's user is refreshed so the row updates.
 */
export function PasswordDialog({
  hasPassword,
  onClose,
}: {
  hasPassword: boolean;
  onClose: () => void;
}) {
  const exit = useDialogExit();
  const router = useRouter();
  const { t } = useLocalizer();
  const tp = useTranslations('settings.account.password');
  const tl = useTranslations('login');
  const [form, setForm] = React.useState<PasswordForm>(EMPTY_PASSWORD_FORM);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [shown, setShown] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  function change(field: PasswordFormField, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    const invalid = validatePasswordForm(form, hasPassword);
    if (invalid) {
      setErrors({
        [invalid.field]: t(
          `settings.account.signIn.errors.${invalid.error}`,
          LIMITS,
        ),
      });
      return;
    }
    setSaving(true);
    try {
      await setPassword(gql, form, hasPassword);
      toast.success(tp(hasPassword ? 'changed_toast' : 'created_toast'));
      // The session user (hasPassword) comes from the server layout.
      router.refresh();
      exit.close(onClose);
    } catch (error) {
      const key = signInMethodErrorKey(error);
      const text = t(key, LIMITS);
      if (
        key === 'settings.account.signIn.errors.currentPasswordInvalid' ||
        key === 'settings.account.signIn.errors.currentPasswordRequired'
      ) {
        setErrors({ current: text });
      } else if (
        key === 'settings.account.signIn.errors.passwordTooShort' ||
        key === 'settings.account.signIn.errors.passwordTooLong'
      ) {
        setErrors({ next: text });
      } else {
        setFormError(text);
      }
      setSaving(false);
    }
  }

  const field = (name: PasswordFormField, autoComplete: string) => ({
    value: form[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      change(name, e.target.value),
    error: errors[name],
    type: shown ? 'text' : 'password',
    autoComplete,
    iconLeft: Lock,
    iconRight: shown ? EyeOff : Eye,
    iconRightAccessibilityLabel: shown
      ? tl('hidePassword')
      : tl('showPassword'),
    onIconRightClick: () => setShown((v) => !v),
    maxLength: PASSWORD_MAX_LENGTH,
    disabled: saving,
  });

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && !saving && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('common.close')}
        className="sm:max-w-md"
      >
        <form onSubmit={save} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{tp(hasPassword ? 'change' : 'create')}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            {hasPassword ? (
              <InputWithIcon
                label={tp('current')}
                {...field('current', 'current-password')}
              />
            ) : null}
            <InputWithIcon
              label={tp('next')}
              {...field('next', 'new-password')}
            />
            <InputWithIcon
              label={tp('confirm')}
              {...field('confirm', 'new-password')}
            />
            <p className="-mt-2 px-1 text-xs text-on-surface-variant">
              {tp('hint', { min: PASSWORD_MIN_LENGTH })}
            </p>
            {formError ? (
              <p role="alert" className="text-sm text-expense">
                {formError}
              </p>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={saving}>
                {tp('cancel')}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={saving}>
              {saving ? tp('saving') : tp('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
