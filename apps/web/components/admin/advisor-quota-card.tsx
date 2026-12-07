'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@finnit/ui/components/ui/card';
import { NumberInput } from '@finnit/ui/components/ui/number-input';

import { adminErrorMessage } from '@/lib/admin/errors';
import {
  GLOBAL_SETTINGS_QUERY,
  MAX_ADVISOR_MESSAGES,
  UPDATE_GLOBAL_SETTINGS_MUTATION,
  type GlobalSettings,
  type GlobalSettingsData,
} from '@/lib/admin/global-settings';
import { gql } from '@/lib/graphql/client';

const inRange = (text: string) =>
  text !== '' && Number(text) >= 0 && Number(text) <= MAX_ADVISOR_MESSAGES;

/** Configuración global → IA: the advisor's default messages per user. */
export function AdvisorQuotaCard() {
  const t = useTranslations('admin.ai.quota');
  const ta = useTranslations();
  const [saved, setSaved] = React.useState<GlobalSettings | null>(null);
  const [daily, setDaily] = React.useState('');
  const [monthly, setMonthly] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [message, setMessage] = React.useState<{
    text: string;
    error?: boolean;
  } | null>(null);

  const show = React.useCallback((settings: GlobalSettings) => {
    setSaved(settings);
    setDaily(String(settings.advisorDailyMessages));
    setMonthly(String(settings.advisorMonthlyMessages));
  }, []);

  React.useEffect(() => {
    gql<GlobalSettingsData>(GLOBAL_SETTINGS_QUERY)
      .then((data) => show(data.globalSettings))
      .catch((e) =>
        setMessage({ text: adminErrorMessage(e, ta), error: true }),
      );
  }, [show, ta]);

  const valid = inRange(daily) && inRange(monthly);
  const changed =
    saved !== null &&
    (Number(daily) !== saved.advisorDailyMessages ||
      Number(monthly) !== saved.advisorMonthlyMessages);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || !changed) return;
    setSaving(true);
    setMessage(null);
    try {
      const data = await gql<{ updateGlobalSettings: GlobalSettings }>(
        UPDATE_GLOBAL_SETTINGS_MUTATION,
        {
          input: {
            advisorDailyMessages: Number(daily),
            advisorMonthlyMessages: Number(monthly),
          },
        },
      );
      show(data.updateGlobalSettings);
      setMessage({ text: t('saved') });
    } catch (e) {
      setMessage({ text: adminErrorMessage(e, ta), error: true });
    } finally {
      setSaving(false);
    }
  }

  const invalid = t('invalid', { max: String(MAX_ADVISOR_MESSAGES) });

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('description')}</CardDescription>
        </div>
      </CardHeader>
      <form
        onSubmit={save}
        noValidate
        className="flex flex-col gap-3 rounded-xl bg-track p-4"
      >
        <div className="grid gap-3 @2xl:grid-cols-2">
          <NumberInput
            label={t('daily')}
            value={daily}
            onValueChange={setDaily}
            maxDigits={5}
            disabled={!saved}
            error={daily !== '' && !inRange(daily) ? invalid : undefined}
          />
          <NumberInput
            label={t('monthly')}
            value={monthly}
            onValueChange={setMonthly}
            maxDigits={5}
            disabled={!saved}
            error={monthly !== '' && !inRange(monthly) ? invalid : undefined}
          />
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {message ? (
            <p
              role={message.error ? 'alert' : 'status'}
              className={
                message.error
                  ? 'mr-auto text-[13px] text-expense'
                  : 'mr-auto text-[13px] text-on-surface-variant'
              }
            >
              {message.text}
            </p>
          ) : null}
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            disabled={!valid || !changed || saving}
          >
            {saving ? t('saving') : t('save')}
          </Button>
        </div>
      </form>
    </Card>
  );
}
