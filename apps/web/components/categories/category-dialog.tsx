'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import { Combobox } from '@finnit/ui/components/ui/combobox';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { Input } from '@finnit/ui/components/ui/input';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import { CategoryIconPicker } from '@/components/categories/category-icon-picker';
import { ExcludeFromTotalsField } from '@/components/categories/exclude-from-totals-field';
import { SelectField } from '@/components/recurring/select-field';
import {
  categoryErrorMessage,
  saveCategory,
  validateCategoryForm,
  type CategoryForm,
  type CategoryFormError,
} from '@finnit/core/categories/api';
import {
  CATEGORY_KINDS,
  CATEGORY_NAME_MAX,
  type SettingsCategory,
} from '@finnit/core/categories/types';
import {
  NO_PARENT,
  initialCategoryForm,
  shownCategoryIcon,
} from '@finnit/core/categories/form';
import { parentOptions } from '@finnit/core/categories/view';
import { useLocalizer } from '@/lib/i18n/client';
import {
  isConflictReloaded,
  useConflictGuard,
} from '@/hooks/use-conflict-guard';

/**
 * Create or edit one of the user's categories: name (any language, it is
 * translated), kind for a main category, the main category it hangs from
 * and its icon. Mounted while open.
 */
export function CategoryDialog({
  category,
  defaults,
  categories,
  onClose,
  onSaved,
}: {
  /** Null to create one. */
  category: SettingsCategory | null;
  /** Starting values for a new one (e.g. "Agregar subcategoría"). */
  defaults?: Partial<CategoryForm>;
  categories: ReadonlyArray<SettingsCategory>;
  onClose: () => void;
  onSaved: (created: boolean) => void;
}) {
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const tf = useTranslations('categories.form');
  const [form, setForm] = React.useState<CategoryForm>(() =>
    initialCategoryForm(category, defaults),
  );
  const [error, setError] = React.useState<CategoryFormError | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const parent = categories.find((c) => c.id === form.parentId);
  const kind = parent?.kind ?? form.kind;
  // Under a main category left out of the totals, it is left out too.
  const inheritedExclusion = Boolean(parent?.excludeFromTotals);
  // A category with subcategories stays a main category.
  const hasChildren = Boolean(
    category && categories.some((c) => c.parentId === category.id),
  );
  const parents = React.useMemo(
    () =>
      parentOptions(categories, kind, category?.id).map((c) => ({
        value: c.id,
        label: c.name,
      })),
    [categories, kind, category?.id],
  );
  const shownIcon = shownCategoryIcon(form.icon, form.name, parent?.icon);

  function update(patch: Partial<CategoryForm>) {
    setForm((current) => ({ ...current, ...patch }));
    if ('name' in patch) setError(null);
  }

  const guard = useConflictGuard(
    'Category',
    category?.id ?? null,
    category?.version,
    category as unknown as Record<string, unknown> | null,
  );

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = validateCategoryForm(form);
    setError(found);
    if (found) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await guard((run) =>
        saveCategory(
          {
            ...form,
            kind,
            excludeFromTotals: inheritedExclusion || form.excludeFromTotals,
          },
          category?.id ?? null,
          run,
        ),
      );
      exit.after(onSaved)(!category);
    } catch (e) {
      if (isConflictReloaded(e)) return exit.close(onClose);
      setSubmitError(categoryErrorMessage(e, t));
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && !saving && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('common.close')}
        className="sm:max-w-lg"
      >
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>
              {category ? tf('editTitle') : tf('createTitle')}
            </DialogTitle>
            <DialogDescription>{tf('description')}</DialogDescription>
          </DialogHeader>

          <DialogBody>
            <Input
              label={tf('name')}
              value={form.name}
              maxLength={CATEGORY_NAME_MAX}
              autoComplete="off"
              autoFocus
              placeholder={tf('namePlaceholder')}
              onChange={(e) => update({ name: e.target.value })}
              error={
                error === 'nameTooLong'
                  ? tf('errors.nameTooLong', { max: CATEGORY_NAME_MAX })
                  : error
                    ? tf(`errors.${error}`)
                    : undefined
              }
            />

            {form.parentId ? null : (
              <SelectField
                label={tf('kind')}
                value={form.kind}
                options={CATEGORY_KINDS.map((value) => ({
                  value,
                  label: tf(`kinds.${value}`),
                }))}
                onChange={(value) =>
                  update({ kind: value, parentId: NO_PARENT })
                }
                disabled={hasChildren}
              />
            )}

            {hasChildren ? null : (
              <div className="flex flex-col gap-1">
                <Combobox
                  label={tf('parent')}
                  options={parents}
                  value={form.parentId || undefined}
                  onChange={(value) => update({ parentId: value ?? NO_PARENT })}
                  placeholder={tf('noParent')}
                  searchPlaceholder={tf('searchParent')}
                  emptyText={tf('noParents')}
                  clearable
                />
                <p className="px-1 text-xs text-on-surface-variant">
                  {parent
                    ? tf('parentHint', { kind: tf(`kinds.${kind}`) })
                    : tf('mainHint')}
                </p>
              </div>
            )}

            <ExcludeFromTotalsField
              checked={form.excludeFromTotals}
              inherited={inheritedExclusion}
              onChange={(checked) => update({ excludeFromTotals: checked })}
            />

            <CategoryIconPicker
              value={form.icon}
              autoIcon={shownIcon}
              onChange={(icon) => update({ icon })}
            />

            {submitError ? (
              <p role="alert" className="text-sm text-expense">
                {submitError}
              </p>
            ) : null}
          </DialogBody>

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={saving}>
                {t('common.cancel')}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={saving}>
              {saving ? tf('saving') : tf('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
