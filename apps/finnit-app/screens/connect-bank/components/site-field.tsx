import * as React from 'react';
import { Eye, EyeOff, KeyRound, User } from 'lucide-react-native';
import { useTranslations } from 'use-intl';
import type { SiteField as SiteFieldDefinition } from '@finnit/bank-connect';

import { TwPressable } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Select } from '@finnit/ui-native/components/ui/select';

/**
 * One field of the bank's login form. Nothing typed here is offered to the
 * OS to save: no autofill, autocorrect or password-manager hints (these
 * are bank credentials for Syncfy, not Finnit's).
 */
export function SiteField({
  field,
  value,
  error,
  onChange,
}: {
  field: SiteFieldDefinition;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations();
  const [visible, setVisible] = React.useState(false);

  if (field.type === 'select') {
    return (
      <Select
        label={field.label}
        options={(field.options ?? []).map((option) => ({ value: option.value, label: option.label }))}
        value={value || null}
        onValueChange={onChange}
        placeholder={t('bankConnect.field.select')}
        error={error}
        closeLabel={t('common.close')}
      />
    );
  }

  const isPassword = field.type === 'password';
  return (
    <Input
      label={field.label}
      error={error}
      icon={isPassword ? KeyRound : User}
      value={value}
      onChangeText={onChange}
      secureTextEntry={isPassword && !visible}
      autoCorrect={false}
      autoCapitalize="none"
      autoComplete="off"
      textContentType="none"
      importantForAutofill="no"
      spellCheck={false}
      trailing={
        isPassword ? (
          <TwPressable
            onPress={() => setVisible((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={visible ? t('bankConnect.field.hide') : t('bankConnect.field.show')}
            className="size-11 items-center justify-center"
          >
            <Icon icon={visible ? EyeOff : Eye} size={20} color="--on-surface-variant" />
          </TwPressable>
        ) : undefined
      }
    />
  );
}
