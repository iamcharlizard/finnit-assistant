'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { SwitchField } from '@finnit/ui/components/ui/switch-field';

import {
  accountErrorMessage,
  setAccountInTotal,
} from '@finnit/core/accounts/api';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * "Incluir en el saldo total" on its own (the app's InTotalSwitch), for
 * "Efectivo", which has no "Editar". Saves at once.
 */
export function InTotalSwitch({
  accountId,
  included,
}: {
  accountId: string;
  included: boolean;
}) {
  const t = useTranslations();
  const l = useLocalizer();
  const router = useRouter();
  const [value, setValue] = React.useState(included);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function change(next: boolean) {
    setValue(next);
    setSaving(true);
    setError(null);
    try {
      await setAccountInTotal(accountId, next, gql);
      router.refresh();
    } catch (e) {
      setValue(!next);
      setError(accountErrorMessage(e, l.t));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-1 rounded-card border border-glass-border bg-surface/60 p-4">
      <SwitchField
        label={t('accounts.inTotal.label')}
        hint={t('accounts.inTotal.hint')}
        checked={value}
        onCheckedChange={(next) => void change(next)}
        disabled={saving}
      />
      {error ? (
        <p role="alert" className="text-xs text-expense">
          {error}
        </p>
      ) : null}
    </div>
  );
}
