import * as React from 'react';
import { useTranslations } from 'use-intl';
import { PiggyBank, Wallet } from 'lucide-react-native';

import {
  fetchSavingsGoal,
  savingsGoalView,
  type ApiSavingsGoal,
} from '@finnit/core/savings/goal';
import { SettingRow } from '@finnit/ui-native/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui-native/components/settings/settings-section';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

import { SavingsGoalSheet } from './savings-goal-sheet';

/** Finanzas: the savings goal the advisor's spending plan uses (online only). */
export function FinancesSection() {
  const t = useTranslations('settings');
  const l = useLocalizer();
  const gql = useGql();
  const [goal, setGoal] = React.useState<ApiSavingsGoal | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [editing, setEditing] = React.useState(false);

  React.useEffect(() => {
    let live = true;
    fetchSavingsGoal(gql)
      .then((found) => live && setGoal(found))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [gql]);

  const view = goal ? savingsGoalView(goal, l.t) : null;

  return (
    <SettingsSection
      title={t('finances')}
      icon={Wallet}
      iconColor="var(--income)"
    >
      <SettingRow
        label={t('savingsGoal.title')}
        description={failed ? t('savingsGoal.loadError') : view?.description}
        icon={PiggyBank}
        onPress={goal ? () => setEditing(true) : undefined}
      >
        {view ? (
          <Text className="text-[13px] font-medium text-highlight">
            {view.value}
          </Text>
        ) : null}
      </SettingRow>
      {editing && goal && view ? (
        <SavingsGoalSheet
          goal={goal}
          fieldText={view.fieldText}
          onSaved={(saved) => {
            setGoal(saved);
            setEditing(false);
          }}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </SettingsSection>
  );
}
