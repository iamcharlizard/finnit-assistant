import * as React from 'react';
import { useTranslations } from 'use-intl';
import { Plus } from 'lucide-react-native';

import { categoryErrorMessage, HIDE_CATEGORY_MUTATION, SHOW_CATEGORY_MUTATION, UPDATE_CATEGORY_MUTATION, type CategoryForm } from '@finnit/core/categories/api';
import { CATEGORIES_QUERY, categoriesData, categoriesVariables, type CategoriesResult } from '@finnit/core/categories/request';
import type { CategoryKind, SettingsCategory } from '@finnit/core/categories/types';
import { categoryTree, type CategoryRow as Row } from '@finnit/core/categories/view';
import { todayKey } from '@finnit/core/finance/dates';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';

import { Screen } from '@/components/shell/screen';
import { toastError, toastSaved, toastUndoable } from '@/lib/feedback/toasts';
import { useGql } from '@/lib/graphql/runner';
import { useView } from '@/lib/graphql/use-view';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { CategoryRow } from './components/category-row';
import { CategorySheet } from './components/category-sheet';
import { DeleteCategorySheet } from './components/delete-category-sheet';

/**
 * Configuración → Categorías: the catalog and the user's own, by kind.
 * Hide or show any; create, edit and delete the user's own.
 */
export function CategoriesScreen() {
  const t = useTranslations('categories');
  const l = useLocalizer();
  const gql = useGql();
  const [kind, setKind] = React.useState<CategoryKind>('expense');
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<{ category: SettingsCategory | null; defaults?: Partial<CategoryForm> } | null>(null);
  const [deleting, setDeleting] = React.useState<SettingsCategory | null>(null);
  const { view, loading, error, refreshing, refresh } = useView({
    query: CATEGORIES_QUERY,
    variables: categoriesVariables(todayKey()),
    build: (data: CategoriesResult) => categoriesData(data),
  });
  const categories = React.useMemo(() => view?.categories ?? [], [view]);
  const byId = React.useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const groups = React.useMemo(() => (view ? categoryTree(view.categories, kind, view.usage, l.locale) : []), [view, kind, l.locale]);

  /** Runs a row's switch; `done` says it worked, `failed` is the error's title. */
  async function run(row: Row, variables: Record<string, unknown>, mutation: string, done: () => void, failed: string) {
    setBusyId(row.id);
    try {
      await gql(mutation, variables);
      done();
      refresh();
    } catch (e) {
      toastError(failed, e, l.t, categoryErrorMessage);
    } finally {
      setBusyId(null);
    }
  }

  // Hiding isn't undone from the toast: showing it again isn't an exact reversal.
  function setHidden(item: Row, hidden: boolean) {
    void run(
      item,
      { id: item.id },
      hidden ? HIDE_CATEGORY_MUTATION : SHOW_CATEGORY_MUTATION,
      () => toastSaved(t(hidden ? 'toasts.hidden' : 'toasts.shown'), l.t),
      t(hidden ? 'toasts.hideFailed' : 'toasts.showFailed'),
    );
  }

  function setExcluded(item: Row, excludeFromTotals: boolean) {
    const save = (value: boolean) => gql(UPDATE_CATEGORY_MUTATION, { id: item.id, input: { excludeFromTotals: value } });
    void run(
      item,
      { id: item.id, input: { excludeFromTotals } },
      UPDATE_CATEGORY_MUTATION,
      () => {
        emitTransactionsChanged();
        // Its previous value back: the same switch, the other way.
        toastUndoable(t(excludeFromTotals ? 'toasts.excluded' : 'toasts.included'), () => save(!excludeFromTotals), l.t, {
          after: () => {
            refresh();
            emitTransactionsChanged();
          },
        });
      },
      t('toasts.excludeFailed'),
    );
  }

  // Lists elsewhere show category names, icons and totals.
  function changed(message: string) {
    toastSaved(message, l.t);
    refresh();
    emitTransactionsChanged();
  }

  const row = (item: Row, main: boolean, parent?: Row) => (
    <CategoryRow
      key={item.id}
      item={item}
      main={main}
      parent={parent}
      busy={busyId === item.id}
      onHiddenChange={(hidden) => setHidden(item, hidden)}
      onExcludedChange={(excludeFromTotals) => setExcluded(item, excludeFromTotals)}
      onEdit={() => {
        const category = byId.get(item.id);
        if (category) setEditing({ category });
      }}
      onAddSubcategory={() => setEditing({ category: null, defaults: { kind: item.kind, parentId: item.id } })}
      onDelete={() => setDeleting(byId.get(item.id) ?? null)}
    />
  );

  return (
    <Screen
      title={t('title')}
      help={t('subtitle')}
      headerTools={
        view ? (
          <Button size="icon-sm" variant="ghost" icon={Plus} label={t('create')} onPress={() => setEditing({ category: null, defaults: { kind } })} />
        ) : null
      }
      sticky={
        <Segmented
          accessibilityLabel={t('title')}
          options={[
            { value: 'expense', label: t('tabs.expense') },
            { value: 'income', label: t('tabs.income') },
          ]}
          value={kind}
          onValueChange={(next) => setKind(next as CategoryKind)}
        />
      }
      back
      withBottomNav={false}
      loading={loading}
      error={error}
      refreshing={refreshing}
      onRefresh={refresh}
    >
      <TwView className="gap-4">
        {groups.map((group) => (
          <TwView key={group.id} className="rounded-card border border-glass-border bg-glass px-4 py-2">
            {row(group, true)}
            {group.children.map((child) => row(child, false, group))}
          </TwView>
        ))}
      </TwView>
      {editing ? (
        <CategorySheet
          category={editing.category}
          defaults={editing.defaults}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={(created) => {
            setEditing(null);
            changed(t(created ? 'toasts.created' : 'toasts.saved'));
          }}
        />
      ) : null}
      {deleting ? (
        <DeleteCategorySheet
          category={deleting}
          categories={categories}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            changed(t('toasts.deleted'));
          }}
        />
      ) : null}
    </Screen>
  );
}
