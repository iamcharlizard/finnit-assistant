import * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Eye, EyeOff, Lock } from 'lucide-react-native';

import {
  EMPTY_RESET_PASSWORD_FORM,
  RESET_PASSWORD_LIMITS,
  isLinkError,
  resetPassword,
  resetRequestError,
  validateResetPasswordForm,
  type ResetPasswordError,
  type ResetPasswordField,
} from '@finnit/core/account/password-reset';
import { TwPressable } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { AuthFrame } from '@/components/auth/auth-frame';
import { useGql } from '@/lib/graphql/runner';

/**
 * The emailed reset link opened in the app (universal link to
 * /reset-password?token=): new password + repeat. Every session ends, so it
 * goes to the login afterwards.
 */
export function ResetPasswordScreen({ token }: { token: string | null }) {
  const t = useTranslations('login.reset');
  const tl = useTranslations('login');
  const router = useRouter();
  const gql = useGql();
  const confirmRef = React.useRef<React.ComponentRef<typeof Input> | null>(null);
  const [form, setForm] = React.useState(EMPTY_RESET_PASSWORD_FORM);
  const [show, setShow] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [problem, setProblem] = React.useState<{ field?: ResetPasswordField; error: ResetPasswordError } | null>(
    token ? null : { error: 'missingToken' },
  );

  async function submit() {
    if (!token) return;
    const invalid = validateResetPasswordForm(form);
    if (invalid) {
      setProblem(invalid);
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      await resetPassword(gql, token, form.next);
      toast.success(t('doneTitle'), { description: t('doneMessage') });
      router.replace('/login');
    } catch (e) {
      setProblem({ error: resetRequestError(e) });
      setSaving(false);
    }
  }

  if (problem && isLinkError(problem.error)) {
    return (
      <AuthFrame title={t('title')}>
        <Text accessibilityRole="alert" className="text-center text-sm text-on-background">
          {t(`errors.${problem.error}`)}
        </Text>
        <Button label={t('askAgain')} variant="secondary" onPress={() => router.replace('/forgot-password')} className="w-full rounded-[14px]" />
      </AuthFrame>
    );
  }

  const errorFor = (field: ResetPasswordField) =>
    problem && (problem.field ?? 'next') === field ? t(`errors.${problem.error}`) : undefined;

  return (
    <AuthFrame title={t('title')} description={t('description')}>
      <Input
        label={t('newPassword')}
        icon={Lock}
        value={form.next}
        onChangeText={(next) => setForm((f) => ({ ...f, next }))}
        secureTextEntry={!show}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        passwordRules={`minlength: ${RESET_PASSWORD_LIMITS.min}; maxlength: ${RESET_PASSWORD_LIMITS.max};`}
        maxLength={RESET_PASSWORD_LIMITS.max}
        autoFocus
        returnKeyType="next"
        onSubmitEditing={() => confirmRef.current?.focus()}
        error={errorFor('next')}
        className="min-h-14 rounded-[14px]"
        trailing={
          <TwPressable
            accessibilityRole="button"
            accessibilityLabel={show ? tl('hidePassword') : tl('showPassword')}
            onPress={() => setShow((v) => !v)}
            className="min-h-14 min-w-12 items-center justify-center"
          >
            <Icon icon={show ? EyeOff : Eye} size={20} color="--on-surface-variant" />
          </TwPressable>
        }
      />
      <Input
        ref={confirmRef}
        label={t('confirm')}
        icon={Lock}
        value={form.confirm}
        onChangeText={(confirm) => setForm((f) => ({ ...f, confirm }))}
        secureTextEntry={!show}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        maxLength={RESET_PASSWORD_LIMITS.max}
        returnKeyType="go"
        onSubmitEditing={submit}
        error={errorFor('confirm')}
        className="min-h-14 rounded-[14px]"
      />
      <Text className="px-1 text-xs text-on-surface-variant">{t('hint', RESET_PASSWORD_LIMITS)}</Text>
      <Button
        label={saving ? t('submitting') : t('submit')}
        size="lg"
        variant="secondary"
        onPress={submit}
        disabled={saving}
        className="w-full rounded-[14px]"
      />
    </AuthFrame>
  );
}
