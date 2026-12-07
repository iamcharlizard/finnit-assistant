'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { BodyMd } from '@finnit/ui/components/ui/typography';

import type { FeatureFlag, FeatureFlagMember } from '@/lib/admin/feature-flags';
import { ADMIN_USERS_QUERY, type AdminUsersPage } from '@/lib/admin/users';
import { gql } from '@/lib/graphql/client';
import { FeatureFlagCard } from './feature-flag-card';

/** Users the lists can take: active, non-admin accounts (invitation-only, so few). */
const CANDIDATES_LIMIT = 100;

function useCandidates(): FeatureFlagMember[] {
  const [users, setUsers] = React.useState<FeatureFlagMember[]>([]);
  React.useEffect(() => {
    gql<AdminUsersPage>(ADMIN_USERS_QUERY, {
      first: CANDIDATES_LIMIT,
      status: 'active',
      role: 'user',
    })
      .then((data) =>
        setUsers(
          data.adminUsers.edges.map(({ node }) => ({
            id: node.id,
            name: node.name,
            email: node.email,
          })),
        ),
      )
      // Without candidates the lists still show and remove; adding waits.
      .catch(() => setUsers([]));
  }, []);
  return users;
}

/** Configuración global → Funciones: each flag's rules and user list. */
export function AdminFeaturesScreen({ initial }: { initial: FeatureFlag[] }) {
  const t = useTranslations('admin.features');
  const [flags, setFlags] = React.useState(initial);
  const candidates = useCandidates();

  const replace = React.useCallback(
    (flag: FeatureFlag) =>
      setFlags((all) => all.map((f) => (f.key === flag.key ? flag : f))),
    [],
  );

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <BodyMd className="font-medium text-on-background">{t('title')}</BodyMd>
        <BodyMd className="text-on-surface-variant">{t('description')}</BodyMd>
      </div>
      {flags.length === 0 ? (
        <BodyMd className="rounded-card bg-track p-6 text-center text-on-surface-variant">
          {t('empty')}
        </BodyMd>
      ) : (
        flags.map((flag) => (
          <FeatureFlagCard
            key={flag.key}
            flag={flag}
            candidates={candidates}
            onSaved={replace}
          />
        ))
      )}
    </div>
  );
}
