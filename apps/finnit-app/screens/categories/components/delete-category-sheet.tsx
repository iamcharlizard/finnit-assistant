import * as React from 'react';
import { useTranslations } from 'use-intl';

import { DELETE_CATEGORY_MUTATION, categoryErrorMessage, categoryReferences } from '@finnit/core/categories/api';
import type { SettingsCategory } from '@finnit/core/categories/types';
import { categoryUses, isInUse, moveTargets, type CategoryReferences } from '@finnit/core/categories/view';
import { categoryOptions } from '@finnit/core/new-entry/options';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

/**
 * The web's DeleteCategoryDialog: deletes one of the user's categories.
 * When something uses it (movements, budgets, rules, subcategories…), the
 * API needs where to move all of it first, so it asks. Mounted while open.
 */
export function DeleteCategorySheet({
  category,
  categories,
  onClose,
  onDeleted,
}: {
  category: SettingsCategory;
  categories: readonly SettingsCategory[];
  onClose: () => void;
  onDeleted: () => void;
}) {
  const t = useTranslations();
  const td = useTranslations('categories.delete');
  const l = useLocalizer();
  const gql = useGql();
  const [refs, setRefs] = React.useState<CategoryReferences | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [moveTo, setMoveTo] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  React.useEffect(() => {
    let live = true;
    categoryReferences(category.id, gql)
      .then((found) => live && setRefs(found))
      .catch((e: unknown) => live && setLoadError(categoryErrorMessage(e, l.t)));
    return () => {
      live = false;
    };
  }, [category.id, gql, l.t]);

  const targets = React.useMemo(
    () =>
      categoryOptions(moveTargets(categories, category), category.kind, l.locale).map((o) => ({
        value: o.value,
        label: o.label,
        hint: o.group && o.group !== o.label ? o.group : undefined,
      })),
    [categories, category, l.locale],
  );
  const inUse = refs ? isInUse(refs) : false;
  const ready = refs !== null && (!inUse || Boolean(moveTo));

  async function confirm() {
    setDeleting(true);
    setError(null);
    try {
      await gql(DELETE_CATEGORY_MUTATION, { id: category.id, moveToId: inUse ? moveTo : null });
      onDeleted();
    } catch (e) {
      setError(categoryErrorMessage(e, l.t));
      setDeleting(false);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && !deleting && onClose()}
      title={td('title', { name: category.name })}
      description={refs === null && !loadError ? t('common.loading') : inUse ? td('inUse') : td('notInUse')}
      closeLabel={t('common.close')}
      footer={
        <Button
          variant="destructive"
          label={deleting ? td('deleting') : inUse ? td('moveAndDelete') : td('confirm')}
          onPress={confirm}
          disabled={!ready || deleting}
          className="w-full"
        />
      }
    >
      <SheetBody>
        {loadError ? (
          <Text accessibilityRole="alert" className="text-[13px] text-expense">
            {loadError}
          </Text>
        ) : null}
        {refs
          ? categoryUses(refs).map(([kind, count]) => (
              <Text key={kind} className="text-sm">
                {`· ${td(`uses.${kind}`, { count })}`}
              </Text>
            ))
          : null}
        {inUse ? (
          <Select
            label={td('moveTo')}
            options={targets}
            value={moveTo}
            onValueChange={setMoveTo}
            placeholder={td('moveToPlaceholder')}
            searchable
            searchPlaceholder={td('search')}
            emptyLabel={td('noTargets')}
            closeLabel={t('common.close')}
          />
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" className="text-[13px] text-expense">
            {error}
          </Text>
        ) : null}
      </SheetBody>
    </Sheet>
  );
}
