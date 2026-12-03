import { useTranslations } from 'use-intl';

import {
  DISPLAY_NAME_MAX,
  privateByRule,
  validateRename,
  type NameSubject,
  type RenameForm,
} from '@finnit/core/categorize/rename';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Switch } from '@finnit/ui-native/components/ui/switch';
import { Text } from '@finnit/ui-native/components/ui/text';

/** A movement's own name and its "Privado" switch (the rule's privacy shows, locked). */
export function EditNameFields({
  subject,
  name,
  onChange,
}: {
  subject: NameSubject;
  name: RenameForm;
  onChange: (next: RenameForm) => void;
}) {
  const t = useTranslations('transaction');
  const byRule = privateByRule(subject);
  const nameError = validateRename(name);
  return (
    <>
      <Input
        label={t('name.ownName')}
        value={name.displayName}
        onChangeText={(displayName) => onChange({ ...name, displayName })}
        placeholder={subject.rule?.displayName ?? t('name.ownNamePlaceholder')}
        maxLength={DISPLAY_NAME_MAX + 10}
        error={nameError ? t('name.tooLong', { max: DISPLAY_NAME_MAX }) : undefined}
      />
      <Text className="-mt-2 px-1 text-xs text-on-surface-variant">
        {subject.rule ? t('name.ownNameHintRule') : t('name.ownNameHint')}
      </Text>
      <TwView className="flex-row items-center justify-between gap-3">
        <TwView className="min-w-0 flex-1">
          <Text weight="medium" className="text-sm">
            {t('name.private')}
          </Text>
          <Text className="text-xs text-on-surface-variant">
            {byRule
              ? t(subject.rule?.isProtected ? 'name.privateByProtectedRule' : 'name.privateByRule', {
                  name: subject.rule?.displayName ?? '',
                })
              : t('name.privateHint')}
          </Text>
        </TwView>
        <Switch
          checked={name.isPrivate || byRule}
          disabled={byRule}
          onCheckedChange={(isPrivate) => onChange({ ...name, isPrivate })}
          accessibilityLabel={t('name.private')}
        />
      </TwView>
    </>
  );
}
