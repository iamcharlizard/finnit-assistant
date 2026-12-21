'use client';

import * as React from 'react';
import { PiggyBank, Wallet } from 'lucide-react';

import { SettingRow } from '@finnit/ui/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui/components/settings/settings-section';
import { Button } from '@finnit/ui/components/ui/button';
import {
  fetchSavingsGoal,
  savingsGoalView,
  type ApiSavingsGoal,
} from '@finnit/core/savings/goal';

import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

import { SavingsGoalDialog } from './savings-goal-dialog';

/** Finanzas: the savings goal the advisor's spending plan uses. */
export function FinancesSection() {
  const { t } = useLocalizer();
  const [goal, setGoal] = React.useState<ApiSavingsGoal | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [editing, setEditing] = React.useState(false);

  React.useEffect(() => {
    fetchSavingsGoal(gql)
      .then(setGoal)
      .catch(() => setFailed(true));
  }, []);

  const view = goal ? savingsGoalView(goal, t) : null;

  return (
    <SettingsSection
      title={t('settings.finances')}
      icon={Wallet}
      iconColor="var(--income)"
    >
      <SettingRow
        label={t('settings.savingsGoal.title')}
        description={
          failed ? t('settings.savingsGoal.loadError') : view?.description
        }
        icon={PiggyBank}
      >
        <div className="flex shrink-0 items-center gap-2">
          {view ? (
            <span className="text-[13px] font-medium text-highlight">
              {view.value}
            </span>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!goal}
            onClick={() => setEditing(true)}
          >
            {t('settings.savingsGoal.edit')}
          </Button>
        </div>
      </SettingRow>
      {editing && goal && view ? (
        <SavingsGoalDialog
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
