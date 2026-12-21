import * as React from 'react';
import { useTranslations } from 'use-intl';

import {
  parseSavingsTarget,
  saveSavingsTarget,
  type ApiSavingsGoal,
} from '@finnit/core/savings/goal';
import { requestErrorMessage } from '@finnit/core/graphql/request';
import { Button } from '@finnit/ui-native/components/ui/button';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';

import { toastSaved } from '@/lib/feedback/toasts';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

/** The web's SavingsGoalDialog: change the savings goal or go back to the suggested one. Mounted while open. */
export function SavingsGoalSheet({
  goal,
  fieldText,
  onSaved,
  onClose,
}: {
  goal: ApiSavingsGoal;
  fieldText: string;
  onSaved: (goal: ApiSavingsGoal) => void;
  onClose: () => void;
}) {
  const t = useTranslations();
  const l = useLocalizer();
  const gql = useGql();
  const [text, setText] = React.useState(fieldText);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const parsed = parseSavingsTarget(text, l.t);
  const fieldError =
    text !== '' && 'error' in parsed ? parsed.error : undefined;
  const canSave = 'value' in parsed && parsed.value !== goal.targetPct;

  async function save(targetPct: number | null) {
    setSaving(true);
    setError(null);
    try {
      const saved = await saveSavingsTarget(gql, targetPct);
      toastSaved(
        t(
          targetPct === null
            ? 'settings.savingsGoal.cleared'
            : 'settings.savingsGoal.saved',
        ),
        l.t,
      );
      onSaved(saved);
    } catch (e) {
      setError(requestErrorMessage(e, l.t));
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={t('settings.savingsGoal.title')}
      description={t('settings.savingsGoal.description')}
      closeLabel={t('common.close')}
      footer={
        <Button
          label={
            saving
              ? t('settings.savingsGoal.saving')
              : t('settings.savingsGoal.save')
          }
          onPress={() => 'value' in parsed && void save(parsed.value)}
          disabled={!canSave || saving}
          className="w-full"
        />
      }
    >
      <SheetBody>
        <NumberInput
          label={t('settings.savingsGoal.field')}
          value={text}
          onValueChange={setText}
          maxDigits={2}
          suffix="%"
          disabled={saving}
          error={fieldError}
        />
        {goal.targetPct !== null && goal.suggestedPct !== null ? (
          <Button
            variant="ghost"
            size="sm"
            label={`${t('settings.savingsGoal.useSuggested')} (${t('settings.savingsGoal.pct', { pct: String(goal.suggestedPct) })})`}
            onPress={() => void save(null)}
            disabled={saving}
            className="self-start"
          />
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" className="text-[13px] text-expense">
            {error}
          </Text>
        ) : null}
      </SheetBody>
    </Sheet>
  );
}
