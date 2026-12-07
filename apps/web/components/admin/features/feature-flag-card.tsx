'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Badge } from '@finnit/ui/components/ui/badge';
import { Button } from '@finnit/ui/components/ui/button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@finnit/ui/components/ui/card';
import { CheckboxRow } from '@finnit/ui/components/ui/checkbox-row';
import { Input } from '@finnit/ui/components/ui/input';
import {
  FEATURE_MODES,
  FEATURE_PLATFORMS,
  isFeatureKey,
  type FeatureMode,
  type FeaturePlatform,
} from '@finnit/core/features/keys';
import {
  dayKeyOf,
  longDate,
  timeOf,
  todayKey,
} from '@finnit/core/finance/dates';
import type { Locale } from '@finnit/core/i18n/locales';

import { SelectField } from '@/components/recurring/select-field';
import { adminErrorMessage } from '@/lib/admin/errors';
import {
  UPDATE_FEATURE_FLAG_MUTATION,
  flagInputOf,
  isValidMinAppVersion,
  sameFlagInput,
  type FeatureFlag,
  type FeatureFlagInput,
  type FeatureFlagMember,
} from '@/lib/admin/feature-flags';
import { gql } from '@/lib/graphql/client';
import { FeatureFlagUsers } from './feature-flag-users';

/** "27 de noviembre, 19:40" in Mexico City, the same on server and browser. */
function changedAt(iso: string, locale: Locale): string {
  const time = timeOf(iso);
  const date = longDate(dayKeyOf(iso), todayKey(), locale);
  return time ? `${date}, ${time}` : date;
}

const MODE_BADGE = {
  off: 'muted',
  users: 'highlight',
  everyone: 'success',
} as const;

/** One feature flag: who sees it, on which platforms and app versions. */
export function FeatureFlagCard({
  flag,
  candidates,
  onSaved,
}: {
  flag: FeatureFlag;
  candidates: FeatureFlagMember[];
  onSaved: (flag: FeatureFlag) => void;
}) {
  const t = useTranslations('admin.features');
  const ta = useTranslations();
  const locale = useLocale() as Locale;
  const saved = React.useMemo(() => flagInputOf(flag), [flag]);
  const [draft, setDraft] = React.useState<FeatureFlagInput>(saved);
  const [version, setVersion] = React.useState(flag.minAppVersion ?? '');
  const [saving, setSaving] = React.useState(false);
  const [message, setMessage] = React.useState<{
    text: string;
    error?: boolean;
  } | null>(null);

  const versionOk = isValidMinAppVersion(version);
  const next = { ...draft, minAppVersion: version.trim() || null };
  const changed = !sameFlagInput(next, saved);

  function togglePlatform(platform: FeaturePlatform, on: boolean) {
    setDraft((d) => ({
      ...d,
      platforms: on
        ? [...d.platforms, platform]
        : d.platforms.filter((p) => p !== platform),
    }));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!versionOk || !changed) return;
    setSaving(true);
    setMessage(null);
    try {
      const data = await gql<{ updateFeatureFlag: FeatureFlag }>(
        UPDATE_FEATURE_FLAG_MUTATION,
        { key: flag.key, input: next },
      );
      onSaved(data.updateFeatureFlag);
      setMessage({ text: t('saved') });
    } catch (e) {
      setMessage({ text: adminErrorMessage(e, ta), error: true });
    } finally {
      setSaving(false);
    }
  }

  // Known flags by their translated name; a key this build doesn't know, as the API describes it.
  const known = isFeatureKey(flag.key) ? flag.key : null;
  return (
    <Card>
      <CardHeader className="flex-wrap">
        <div className="min-w-0">
          <CardTitle>{known ? t(`names.${known}.label`) : flag.key}</CardTitle>
          <CardDescription>
            {known ? t(`names.${known}.description`) : flag.description}
          </CardDescription>
        </div>
        <Badge variant={MODE_BADGE[flag.mode]}>{t(`modes.${flag.mode}`)}</Badge>
      </CardHeader>

      <form
        onSubmit={save}
        noValidate
        className="flex flex-col gap-4 rounded-xl bg-track p-4"
      >
        <div className="grid gap-4 @2xl:grid-cols-2">
          <SelectField<FeatureMode>
            label={t('mode')}
            value={draft.mode}
            options={FEATURE_MODES.map((mode) => ({
              value: mode,
              label: t(`modes.${mode}`),
            }))}
            onChange={(mode) => setDraft((d) => ({ ...d, mode }))}
          />
          <div className="flex flex-col gap-1.5">
            <Input
              label={t('minAppVersion')}
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              placeholder="2.4.0"
              inputMode="decimal"
              maxLength={20}
              error={versionOk ? undefined : t('minAppVersionError')}
            />
            <p className="px-1 text-xs text-on-surface-variant">
              {t('minAppVersionHint')}
            </p>
          </div>
        </div>

        <fieldset className="flex flex-col gap-1">
          <legend className="px-1 text-label-sm font-medium uppercase tracking-widest text-on-surface-variant">
            {t('platforms')}
          </legend>
          <div className="flex flex-wrap gap-x-4">
            {FEATURE_PLATFORMS.map((platform) => (
              <CheckboxRow
                key={platform}
                label={t(`platformNames.${platform}`)}
                checked={draft.platforms.includes(platform)}
                onChange={(on) => togglePlatform(platform, on)}
              />
            ))}
          </div>
          <p className="px-1 text-xs text-on-surface-variant">
            {t('platformsHint')}
          </p>
        </fieldset>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <p
            role={message?.error ? 'alert' : 'status'}
            className={
              message?.error
                ? 'mr-auto text-[13px] text-expense'
                : 'mr-auto text-[12px] text-on-surface-variant'
            }
          >
            {message?.text ??
              t('lastChange', { date: changedAt(flag.updatedAt, locale) })}
          </p>
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            disabled={!changed || !versionOk || saving}
          >
            {saving ? t('saving') : t('save')}
          </Button>
        </div>
      </form>

      <FeatureFlagUsers flag={flag} candidates={candidates} onSaved={onSaved} />
    </Card>
  );
}
