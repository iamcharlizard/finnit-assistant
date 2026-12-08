import * as React from 'react';
import { useTranslations } from 'use-intl';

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
import { Button } from '@finnit/ui-native/components/ui/button';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';
import { TwView } from '@finnit/ui-native/lib/tw';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

const LIMITS = { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH };

/** Where a refusal shows: under its field, or under the form (`form`). */
type ErrorAt = { at: PasswordFormField | 'form'; text: string };

/**
 * Creates the account's password (no current one) or changes it. Sessions
 * stay open. The account's email goes in a read-only username field so iOS
 * offers a strong password and saves it to the keychain under that email.
 */
export function PasswordSheet({
  email,
  hasPassword,
  onClose,
  onSaved,
}: {
  email: string;
  hasPassword: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('settings.account.password');
  const l = useLocalizer();
  const run = useGql();
  const [form, setForm] = React.useState<PasswordForm>(EMPTY_PASSWORD_FORM);
  const [error, setError] = React.useState<ErrorAt | null>(null);
  const [saving, setSaving] = React.useState(false);

  const edit = (field: PasswordFormField) => (value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    if (error?.at === field) setError(null);
  };

  async function submit() {
    const invalid = validatePasswordForm(form, hasPassword);
    if (invalid) {
      setError({ at: invalid.field, text: l.t(`settings.account.signIn.errors.${invalid.error}`, LIMITS) });
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await setPassword(run, form, hasPassword);
      toast.success(t(hasPassword ? 'changed_toast' : 'created_toast'));
      onSaved();
    } catch (e) {
      const key = signInMethodErrorKey(e);
      const onCurrent = key.endsWith('.currentPasswordInvalid') || key.endsWith('.currentPasswordRequired');
      setError({ at: onCurrent ? 'current' : 'form', text: l.t(key, LIMITS) });
      setSaving(false);
    }
  }

  const errorOf = (field: PasswordFormField) => (error?.at === field ? error.text : undefined);

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={t(hasPassword ? 'change' : 'create')}
      closeLabel={l.t('common.close')}
      footer={
        <TwView className="flex-row gap-2">
          <Button variant="outline" label={t('cancel')} onPress={onClose} disabled={saving} className="flex-1" />
          <Button label={saving ? t('saving') : t('save')} onPress={submit} disabled={saving} className="flex-1" />
        </TwView>
      }
    >
      <SheetBody>
        <Input
          label={l.t('login.email')}
          value={email}
          editable={false}
          disabled
          textContentType="username"
          autoComplete="username"
        />
        {hasPassword ? (
          <Input
            label={t('current')}
            value={form.current}
            onChangeText={edit('current')}
            error={errorOf('current')}
            secureTextEntry
            textContentType="password"
            autoComplete="current-password"
            autoCapitalize="none"
            autoFocus
          />
        ) : null}
        <Input
          label={t('next')}
          value={form.next}
          onChangeText={edit('next')}
          error={errorOf('next')}
          secureTextEntry
          textContentType="newPassword"
          autoComplete="new-password"
          autoCapitalize="none"
          passwordRules={`minlength: ${PASSWORD_MIN_LENGTH}; maxlength: ${PASSWORD_MAX_LENGTH};`}
          autoFocus={!hasPassword}
        />
        <Input
          label={t('confirm')}
          value={form.confirm}
          onChangeText={edit('confirm')}
          error={errorOf('confirm')}
          secureTextEntry
          textContentType="newPassword"
          autoComplete="new-password"
          autoCapitalize="none"
          onSubmitEditing={submit}
        />
        <Text className="text-[13px] text-on-surface-variant">{t('hint', { min: PASSWORD_MIN_LENGTH })}</Text>
        {error?.at === 'form' ? (
          <Text accessibilityRole="alert" className="text-[13px] text-expense">
            {error.text}
          </Text>
        ) : null}
      </SheetBody>
    </Sheet>
  );
}
