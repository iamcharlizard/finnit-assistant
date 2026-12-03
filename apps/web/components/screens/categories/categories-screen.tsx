'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@finnit/ui/components/ui/tabs';
import { toast } from '@finnit/ui/components/ui/toaster';

import { CategoryDialog } from '@/components/categories/category-dialog';
import { DeleteCategoryDialog } from '@/components/categories/delete-category-dialog';
import { PageHeader } from '@/components/page-header';
import { CategoryGroupCard } from '@/components/screens/categories/components/category-group-card';
import { CategoryRowActions } from '@/components/screens/categories/components/category-row-actions';
import {
  HIDE_CATEGORY_MUTATION,
  SHOW_CATEGORY_MUTATION,
  categoryErrorMessage,
  type CategoryForm,
} from '@finnit/core/categories/api';
import type { CategoriesData } from '@/lib/categories/load';
import {
  CATEGORY_KINDS,
  type CategoryKind,
  type SettingsCategory,
} from '@finnit/core/categories/types';
import {
  categoryTree,
  type CategoryGroup,
  type CategoryRow,
} from '@finnit/core/categories/view';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

type Editing = {
  category: SettingsCategory | null;
  defaults?: Partial<CategoryForm>;
} | null;

/**
 * Configuración → Categorías: the shared catalog (read-only; each one can
 * be hidden from the pickers) and the user's own categories, which they
 * create, edit and delete. Spending and income in separate tabs.
 */
export function CategoriesScreen({ data }: { data: CategoriesData }) {
  const t = useTranslations('categories');
  const { t: translate, locale } = useLocalizer();
  const router = useRouter();
  const [tab, setTab] = React.useState<CategoryKind>('expense');
  const [editing, setEditing] = React.useState<Editing>(null);
  const [deleting, setDeleting] = React.useState<SettingsCategory | null>(null);
  const [open, setOpen] = React.useState<ReadonlySet<string>>(new Set());
  const [pending, startTransition] = React.useTransition();
  // The switch flips at once; the server's list replaces it after the refresh.
  const [categories, setOptimisticHidden] = React.useOptimistic(
    data.categories,
    (list, change: { ids: string[]; hidden: boolean }) =>
      list.map((c) =>
        change.ids.includes(c.id) ? { ...c, hidden: change.hidden } : c,
      ),
  );
  const byId = React.useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );
  const trees = React.useMemo(
    () =>
      Object.fromEntries(
        CATEGORY_KINDS.map((kind) => [
          kind,
          categoryTree(categories, kind, data.usage, locale),
        ]),
      ) as Record<CategoryKind, CategoryGroup[]>,
    [categories, data.usage, locale],
  );

  const toggleOpen = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  function setHidden(row: CategoryRow, hidden: boolean) {
    // A main category hides with its subcategories; showing a subcategory
    // shows its main category too.
    const ids = [
      row.id,
      ...categories.filter((c) => c.parentId === row.id).map((c) => c.id),
      ...(!hidden && row.parentId ? [row.parentId] : []),
    ];
    startTransition(async () => {
      setOptimisticHidden({ ids, hidden });
      try {
        await gql(hidden ? HIDE_CATEGORY_MUTATION : SHOW_CATEGORY_MUTATION, {
          id: row.id,
        });
        router.refresh();
      } catch (error) {
        toast.error(categoryErrorMessage(error, translate));
      }
    });
  }

  const actions = (row: CategoryRow) => {
    const category = byId.get(row.id);
    if (!category) return null;
    return (
      <CategoryRowActions
        row={row}
        disabled={pending}
        onHiddenChange={(hidden) => setHidden(row, hidden)}
        onEdit={() => setEditing({ category })}
        onDelete={() => setDeleting(category)}
      />
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        back={{ href: '/settings', label: t('back') }}
        actions={
          <Button
            size="sm"
            onClick={() =>
              setEditing({ category: null, defaults: { kind: tab } })
            }
          >
            <Plus aria-hidden /> {t('create')}
          </Button>
        }
      />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <Tabs value={tab} onValueChange={(v) => setTab(v as CategoryKind)}>
          <TabsList>
            {CATEGORY_KINDS.map((kind) => (
              <TabsTrigger key={kind} value={kind}>
                {t(`tabs.${kind}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          {CATEGORY_KINDS.map((kind) => (
            <TabsContent key={kind} value={kind} className="mt-4">
              <ul className="flex flex-col gap-3">
                {trees[kind].map((group) => (
                  <CategoryGroupCard
                    key={group.id}
                    group={group}
                    open={open.has(group.id)}
                    onToggle={() => toggleOpen(group.id)}
                    actions={actions}
                    onAddSubcategory={() =>
                      setEditing({
                        category: null,
                        defaults: { kind, parentId: group.id },
                      })
                    }
                  />
                ))}
              </ul>
            </TabsContent>
          ))}
        </Tabs>
      </div>

      {editing ? (
        <CategoryDialog
          category={editing.category}
          defaults={editing.defaults}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={(created) => {
            setEditing(null);
            toast.success(t(created ? 'toasts.created' : 'toasts.saved'));
            startTransition(() => router.refresh());
          }}
        />
      ) : null}
      {deleting ? (
        <DeleteCategoryDialog
          category={deleting}
          categories={categories}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            toast.success(t('toasts.deleted'));
            startTransition(() => router.refresh());
          }}
        />
      ) : null}
    </div>
  );
}
