'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Loader2, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@finnit/ui/components/ui/dropdown-menu';
import { toast } from '@finnit/ui/components/ui/toaster';
import { cn } from '@finnit/ui/lib/utils';

import {
  ConfirmDialog,
  type ConfirmRequest,
} from '@/components/admin/confirm-dialog';
import { gql, requestErrorMessage } from '@/lib/graphql/client';
import {
  deleteAllConversations,
  deleteConversation,
  type ConversationsPage,
} from '@finnit/core/advisor/api';
import type { ApiAdvisorConversation } from '@finnit/core/advisor/request';
import { dayKeyOf, shortDate } from '@finnit/core/finance/dates';

import { RenameDialog } from './rename-dialog';

export type ConversationsChange = {
  renamed?: { id: string; title: string };
  deleted?: string | 'all';
};

/**
 * The saved conversations, newest first: open one, start a new one, rename
 * or delete one, or delete them all (each delete asks first).
 */
export function ConversationList({
  page,
  activeId,
  opening,
  onOpen,
  onNew,
  onLoadMore,
  onChanged,
}: {
  page: ConversationsPage;
  activeId: string | null;
  opening: string | null;
  onOpen: (id: string) => void;
  onNew: () => void;
  onLoadMore: () => void;
  onChanged: (change: ConversationsChange) => void;
}) {
  const t = useTranslations('advisor');
  const tr = useTranslations();
  const locale = useLocale();
  const [confirm, setConfirm] = React.useState<ConfirmRequest | null>(null);
  const [renaming, setRenaming] = React.useState<ApiAdvisorConversation | null>(
    null,
  );
  const titleOf = (c: ApiAdvisorConversation) =>
    c.title || t('conversations.untitled');

  const remove = (c: ApiAdvisorConversation) =>
    setConfirm({
      title: t('conversations.deleteTitle'),
      description: t('conversations.deleteBody'),
      confirmLabel: t('conversations.deleteConfirm'),
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteConversation(gql, c.id);
          onChanged({ deleted: c.id });
          toast.success(t('conversations.deleted'));
        } catch (error) {
          toast.error(requestErrorMessage(error, tr));
        }
      },
    });

  const removeAll = () =>
    setConfirm({
      title: t('conversations.deleteAllTitle'),
      description: t('conversations.deleteAllBody'),
      confirmLabel: t('conversations.deleteAllConfirm'),
      destructive: true,
      onConfirm: async () => {
        try {
          const count = await deleteAllConversations(gql);
          onChanged({ deleted: 'all' });
          toast.success(t('conversations.allDeleted', { count }));
        } catch (error) {
          toast.error(requestErrorMessage(error, tr));
        }
      },
    });

  return (
    <nav aria-label={t('conversations.title')} className="flex flex-col gap-3">
      <Button variant="outline" size="sm" onClick={onNew} className="w-full">
        <Plus aria-hidden />
        {t('newConversation')}
      </Button>
      <h2 className="px-1 text-xs font-medium text-on-surface-variant">
        {t('conversations.title')}
      </h2>
      {page.conversations.length === 0 ? (
        <p className="px-1 text-sm text-on-surface-variant">
          {t('conversations.empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {page.conversations.map((c) => {
            const active = c.id === activeId;
            return (
              <li
                key={c.id}
                className={cn(
                  'group flex items-center gap-1 rounded-input pr-1 transition-colors',
                  active ? 'bg-track' : 'hover:bg-accent',
                )}
              >
                <button
                  type="button"
                  onClick={() => onOpen(c.id)}
                  aria-current={active ? 'page' : undefined}
                  className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-input px-3 py-1.5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <span className="truncate text-sm text-on-background">
                    {titleOf(c)}
                  </span>
                  <span className="text-[11px] text-on-surface-variant">
                    {shortDate(dayKeyOf(c.lastMessageAt), locale)}
                  </span>
                </button>
                {opening === c.id ? (
                  <Loader2
                    aria-hidden
                    className="size-4 animate-spin text-on-surface-variant"
                  />
                ) : null}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`${t('conversations.rename')}, ${t('conversations.delete')}: ${titleOf(c)}`}
                    >
                      <MoreHorizontal aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setRenaming(c)}>
                      <Pencil aria-hidden />
                      {t('conversations.rename')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => remove(c)}
                      className="text-expense"
                    >
                      <Trash2 aria-hidden />
                      {t('conversations.delete')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            );
          })}
        </ul>
      )}
      {page.hasNextPage ? (
        <Button variant="link" size="sm" onClick={onLoadMore}>
          {t('conversations.loadMore')}
        </Button>
      ) : null}
      {page.conversations.length > 0 ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={removeAll}
          className="self-start text-expense"
        >
          <Trash2 aria-hidden />
          {t('conversations.deleteAll')}
        </Button>
      ) : null}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
      {renaming ? (
        <RenameDialog
          id={renaming.id}
          title={renaming.title ?? ''}
          onClose={() => setRenaming(null)}
          onRenamed={(title) => {
            onChanged({ renamed: { id: renaming.id, title } });
            setRenaming(null);
          }}
        />
      ) : null}
    </nav>
  );
}
