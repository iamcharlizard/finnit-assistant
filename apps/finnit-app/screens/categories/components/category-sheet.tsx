import * as React from 'react';
import { useTranslations } from 'use-intl';

import { categoryErrorMessage, saveCategory, validateCategoryForm, type CategoryForm, type CategoryFormError } from '@finnit/core/categories/api';
import { NO_PARENT, initialCategoryForm, shownCategoryIcon } from '@finnit/core/categories/form';
import { CATEGORY_KINDS, CATEGORY_NAME_MAX, type CategoryKind, type SettingsCategory } from '@finnit/core/categories/types';
import { parentOptions } from '@finnit/core/categories/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { CategoryIconPicker } from '@finnit/ui-native/components/finance/category-icon-picker';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { SwitchField } from '@finnit/ui-native/components/ui/switch-field';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

/**
 * The web's CategoryDialog: create or edit one of the user's categories
 * (name, kind of a main category, the main category it hangs from, "No
 * cuenta en sumas" and its icon). Mounted while open.
 */
export function CategorySheet({
  category,
  defaults,
  categories,
  onClose,
  onSaved,
}: {
  /** Null to create one. */
  category: SettingsCategory | null;
  /** A new one's starting values (the tab's kind, a parent). */
  defaults?: Partial<CategoryForm>;
  categories: readonly SettingsCategory[];
  onClose: () => void;
  onSaved: (created: boolean) => void;
}) {
  const t = useTranslations();
  const tf = useTranslations('categories.form');
  const l = useLocalizer();
  const gql = useGql();
  const [form, setForm] = React.useState<CategoryForm>(() => initialCategoryForm(category, defaults));
  const [error, setError] = React.useState<CategoryFormError | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const parent = categories.find((c) => c.id === form.parentId);
  const kind = parent?.kind ?? form.kind;
  // Under a main category left out of the totals, it is left out too.
  const inheritedExclusion = Boolean(parent?.excludeFromTotals);
  // A category with subcategories stays a main category of its kind.
  const hasChildren = Boolean(category && categories.some((c) => c.parentId === category.id));
  const parents = [
    { value: NO_PARENT, label: tf('noParent') },
    ...parentOptions(categories, kind, category?.id).map((c) => ({ value: c.id, label: c.name })),
  ];
  const update = (patch: Partial<CategoryForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    if ('name' in patch) setError(null);
  };

  async function submit() {
    const found = validateCategoryForm(form);
    setError(found);
    if (found) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await saveCategory({ ...form, kind, excludeFromTotals: inheritedExclusion || form.excludeFromTotals }, category?.id ?? null, gql);
      onSaved(!category);
    } catch (e) {
      setSubmitError(categoryErrorMessage(e, l.t));
      setSaving(false);
    }
  }

  const nameError = error === 'nameTooLong' ? tf('errors.nameTooLong', { max: CATEGORY_NAME_MAX }) : error ? tf(`errors.${error}`) : undefined;

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={category ? tf('editTitle') : tf('createTitle')}
      description={tf('description')}
      closeLabel={t('common.close')}
      footer={<Button variant="secondary" label={saving ? tf('saving') : tf('save')} onPress={submit} disabled={saving} className="w-full" />}
    >
      <SheetBody>
        <Input
          label={tf('name')}
          value={form.name}
          maxLength={CATEGORY_NAME_MAX}
          autoFocus={!category}
          placeholder={tf('namePlaceholder')}
          onChangeText={(name) => update({ name })}
          error={nameError}
        />
        {form.parentId ? null : (
          <TwView className="gap-1">
            <Text weight="medium" className="px-1 text-sm">
              {tf('kind')}
            </Text>
            {hasChildren ? (
              <Text className="px-1 text-sm text-on-surface-variant">{tf(`kinds.${form.kind}`)}</Text>
            ) : (
              <Segmented
                accessibilityLabel={tf('kind')}
                options={CATEGORY_KINDS.map((value) => ({ value, label: tf(`kinds.${value}`) }))}
                value={form.kind}
                onValueChange={(value) => update({ kind: value as CategoryKind, parentId: NO_PARENT })}
              />
            )}
          </TwView>
        )}
        {hasChildren ? null : (
          <TwView className="gap-1">
            <Select
              label={tf('parent')}
              options={parents}
              value={form.parentId}
              onValueChange={(parentId) => update({ parentId })}
              searchable
              searchPlaceholder={tf('searchParent')}
              emptyLabel={tf('noParents')}
              closeLabel={t('common.close')}
            />
            <Text className="px-1 text-xs text-on-surface-variant">
              {parent ? tf('parentHint', { kind: tf(`kinds.${kind}`) }) : tf('mainHint')}
            </Text>
          </TwView>
        )}
        <SwitchField
          label={tf('excludeFromTotals')}
          hint={inheritedExclusion ? tf('excludeFromTotalsInherited') : tf('excludeFromTotalsHint')}
          checked={inheritedExclusion || form.excludeFromTotals}
          disabled={inheritedExclusion}
          onCheckedChange={(excludeFromTotals) => update({ excludeFromTotals })}
        />
        <CategoryIconPicker
          label={tf('icon')}
          autoLabel={tf('iconAuto')}
          iconLabel={(key) => tf(`icons.${key}`)}
          value={form.icon}
          autoIcon={shownCategoryIcon(form.icon, form.name, parent?.icon)}
          onChange={(icon) => update({ icon })}
        />
        {submitError ? (
          <Text accessibilityRole="alert" className="text-[13px] text-expense">
            {submitError}
          </Text>
        ) : null}
      </SheetBody>
    </Sheet>
  );
}
