'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { KeyRound, Plus, Trash2 } from 'lucide-react';

import { Badge } from '@finnit/ui/components/ui/badge';
import { Button } from '@finnit/ui/components/ui/button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@finnit/ui/components/ui/card';
import { DataTable, type ColumnDef } from '@finnit/ui/components/ui/data-table';
import { toast } from '@finnit/ui/components/ui/toaster';

import {
  MAX_API_KEYS,
  type ApiKeyInfo,
  type CreatedApiKey,
} from '@finnit/core/developers/request';
import {
  apiKeyRows,
  canCreateApiKey,
  type ApiKeyRow,
} from '@finnit/core/developers/view';

import {
  ConfirmDialog,
  type ConfirmRequest,
} from '@/components/admin/confirm-dialog';
import { useTableLabels } from '@/components/use-table-labels';
import { revokeApiKey } from '@/lib/developers/api';
import { useLocalizer } from '@/lib/i18n/client';

import { ApiKeySecretDialog } from './api-key-secret-dialog';
import { CreateApiKeyDialog } from './create-api-key-dialog';

/** The user's API keys: create one (its secret shown once), see when each was used, revoke. */
export function ApiKeysCard({
  keys,
  onChanged,
}: {
  keys: ApiKeyInfo[];
  onChanged: () => Promise<void>;
}) {
  const localizer = useLocalizer();
  const t = useTranslations('developers.apiKeys');
  const labels = useTableLabels();
  const [creating, setCreating] = React.useState(false);
  const [created, setCreated] = React.useState<CreatedApiKey | null>(null);
  const [confirm, setConfirm] = React.useState<ConfirmRequest | null>(null);
  const rows = React.useMemo(() => apiKeyRows(keys, localizer), [keys, localizer]);
  const canCreate = canCreateApiKey(keys);

  const askRevoke = React.useCallback(
    (row: ApiKeyRow) =>
      setConfirm({
        title: t('confirmRevoke.title', { name: row.name }),
        description: t('confirmRevoke.description'),
        confirmLabel: t('confirmRevoke.confirm'),
        destructive: true,
        onConfirm: () => {
          setConfirm(null);
          revokeApiKey(row.id)
            .then(() => {
              toast.success(t('revoked'));
              return onChanged();
            })
            .catch(() => toast.error(t('revokeFailed')));
        },
      }),
    [t, onChanged],
  );

  const columns = React.useMemo<ColumnDef<ApiKeyRow>[]>(
    () => [
      {
        accessorKey: 'name',
        header: t('columns.name'),
        enableSorting: true,
        meta: { cellClassName: 'font-medium text-on-background' },
      },
      {
        accessorKey: 'prefix',
        header: t('columns.prefix'),
        meta: { cellClassName: 'font-mono text-xs whitespace-nowrap' },
      },
      {
        id: 'scopes',
        header: t('columns.scopes'),
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            {row.original.scopes.map((scope) => (
              <Badge key={scope.scope} variant="muted" title={scope.scope}>
                {scope.label}
              </Badge>
            ))}
          </div>
        ),
      },
      {
        accessorKey: 'createdAt',
        header: t('columns.createdAt'),
        enableSorting: true,
        sortingFn: (a, b) =>
          a.original.createdAtIso.localeCompare(b.original.createdAtIso),
        meta: { cellClassName: 'whitespace-nowrap' },
      },
      {
        accessorKey: 'lastUsed',
        header: t('columns.lastUsedAt'),
        meta: { cellClassName: 'whitespace-nowrap' },
      },
      {
        accessorKey: 'expires',
        header: t('columns.expiresAt'),
        cell: ({ row }) =>
          row.original.expired ? (
            <Badge variant="expense">{row.original.expires}</Badge>
          ) : (
            row.original.expires
          ),
        meta: { cellClassName: 'whitespace-nowrap' },
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">{t('columns.actions')}</span>,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-expense"
            aria-label={t('revokeLabel', { name: row.original.name })}
            onClick={() => askRevoke(row.original)}
          >
            <Trash2 className="size-4" /> {t('revoke')}
          </Button>
        ),
        meta: { align: 'right' },
      },
    ],
    [t, askRevoke],
  );

  return (
    <Card>
      <CardHeader className="flex-col @2xl:flex-row">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle className="flex items-center gap-2">
            <KeyRound aria-hidden className="size-5 text-highlight" />
            {t('title')}
          </CardTitle>
          <CardDescription>{t('description')}</CardDescription>
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={!canCreate}
          onClick={() => setCreating(true)}
        >
          <Plus className="size-4" /> {t('create')}
        </Button>
      </CardHeader>
      {canCreate ? null : (
        <p className="text-sm text-on-surface-variant">
          {t('limit', { max: MAX_API_KEYS })}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="rounded-card border border-outline bg-surface p-6 text-sm text-on-surface-variant">
          {t('empty')}
        </p>
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          getRowId={(row) => row.id}
          labels={labels}
          className="rounded-card border border-outline bg-surface"
        />
      )}
      {creating ? (
        <CreateApiKeyDialog
          onClose={() => setCreating(false)}
          onCreated={(result) => {
            setCreating(false);
            setCreated(result);
            void onChanged();
          }}
        />
      ) : null}
      {created ? (
        <ApiKeySecretDialog created={created} onClose={() => setCreated(null)} />
      ) : null}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </Card>
  );
}
