'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { Combobox } from '@finnit/ui/components/ui/combobox';

import { adminErrorMessage } from '@/lib/admin/errors';
import {
  SET_FEATURE_FLAG_USERS_MUTATION,
  type FeatureFlag,
  type FeatureFlagMember,
} from '@/lib/admin/feature-flags';
import { gql } from '@/lib/graphql/client';

/**
 * The users a flag lists (who gets it in the "users" mode). Adding or
 * removing one saves the whole list at once.
 */
export function FeatureFlagUsers({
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
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const listed = new Set(flag.users.map((u) => u.id));
  const options = candidates
    .filter((u) => !listed.has(u.id))
    .map((u) => ({ value: u.id, label: u.name, keywords: [u.email] }));

  async function save(userIds: string[]) {
    setSaving(true);
    setError(null);
    try {
      const data = await gql<{ setFeatureFlagUsers: FeatureFlag }>(
        SET_FEATURE_FLAG_USERS_MUTATION,
        { key: flag.key, userIds },
      );
      onSaved(data.setFeatureFlagUsers);
    } catch (e) {
      setError(adminErrorMessage(e, ta));
    } finally {
      setSaving(false);
    }
  }

  const ids = flag.users.map((u) => u.id);

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-track p-4">
      <div>
        <p className="font-medium text-on-background">{t('users')}</p>
        <p className="text-xs text-on-surface-variant">{t('usersHint')}</p>
      </div>

      {flag.users.length === 0 ? (
        <p className="text-[13px] text-on-surface-variant">{t('noUsers')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-outline/40">
          {flag.users.map((user) => (
            <li key={user.id} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-on-background">
                  {user.name}
                </p>
                <p className="truncate text-xs text-on-surface-variant">
                  {user.email}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={saving}
                aria-label={t('removeUser', { name: user.name })}
                onClick={() => void save(ids.filter((id) => id !== user.id))}
              >
                <X className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Combobox
        options={options}
        value={undefined}
        onChange={(id) => {
          if (id) void save([...ids, id]);
        }}
        placeholder={t('addUser')}
        searchPlaceholder={t('searchUser')}
        emptyText={t('noUserMatch')}
        disabled={saving}
        aria-label={t('addUser')}
      />
      {error ? (
        <p role="alert" className="text-[13px] text-expense">
          {error}
        </p>
      ) : null}
    </div>
  );
}
