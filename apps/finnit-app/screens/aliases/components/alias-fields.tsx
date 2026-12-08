import * as React from 'react';
import { useTranslations } from 'use-intl';
import { ChevronDown, LockKeyhole, Sparkles } from 'lucide-react-native';

import { DISPLAY_NAME_MAX, PATTERN_MAX } from '@finnit/core/aliases/form';
import { MATCH_TYPES, type AliasMatchType } from '@finnit/core/aliases/types';
import type { CategorizeCategory } from '@finnit/core/categorize/types';
import { categoryOptions } from '@finnit/core/new-entry/options';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Input } from '@finnit/ui-native/components/ui/input';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { SwitchField } from '@finnit/ui-native/components/ui/switch-field';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { AliasPreview } from './alias-preview';
import type { AliasEditor } from './use-alias-editor';

/** "Sin cambiar categoría" / "Ninguna" in the selects. */
const NONE = '';

/**
 * The web's AliasFields: how it matches, the pattern (with the AI
 * suggestion, online only, and the live preview), its name, category,
 * "Va a mi cuenta", privacy and PIN protection, and the advanced options.
 */
export function AliasFields({
  editor,
  categories,
  accounts,
  hasPin,
  online,
}: {
  editor: AliasEditor;
  categories: CategorizeCategory[];
  /** Account names by id ("Va a mi cuenta"). */
  accounts: Record<string, string>;
  hasPin: boolean;
  online: boolean;
}) {
  const t = useTranslations();
  const tf = useTranslations('aliases.form');
  const l = useLocalizer();
  const { form, update } = editor;
  const [advanced, setAdvanced] = React.useState(false);
  const categoryItems = React.useMemo(
    () => [
      { value: NONE, label: tf('categoryPlaceholder') },
      ...categoryOptions(categories, 'any', l.locale).map((o) => ({
        value: o.value,
        label: o.label,
        hint: o.group && o.group !== o.label ? o.group : undefined,
      })),
    ],
    [categories, l.locale, tf],
  );
  const accountItems = React.useMemo(
    () => [{ value: NONE, label: tf('transferToNone') }, ...Object.entries(accounts).map(([value, label]) => ({ value, label }))],
    [accounts, tf],
  );

  return (
    <>
      <TwView className="gap-1">
        <Select
          label={tf('matchType')}
          options={MATCH_TYPES.map((value) => ({ value, label: t(`aliases.matchTypes.${value}`) }))}
          value={form.matchType}
          onValueChange={(matchType: AliasMatchType) => update({ matchType })}
          closeLabel={t('common.close')}
        />
        <Text className="px-1 text-xs text-on-surface-variant">{tf(`matchTypeHints.${form.matchType}`)}</Text>
      </TwView>

      <TwView className="gap-1">
        <Input
          label={tf('pattern')}
          value={form.pattern}
          maxLength={PATTERN_MAX}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          onChangeText={(pattern) => update({ pattern })}
          error={editor.patternError}
        />
        <Text className="px-1 text-xs text-on-surface-variant">{tf('patternHint')}</Text>
        {online && editor.examples.length ? (
          <TwView className="gap-1 px-1 pt-1">
            <Button
              variant="outline"
              size="sm"
              icon={Sparkles}
              className="self-start"
              disabled={editor.suggesting}
              label={editor.suggesting ? tf('suggestion.running') : tf('suggestion.button')}
              onPress={() => void editor.suggestPattern()}
            />
            <Text className="text-[11px] text-on-surface-variant">{tf('suggestion.privacy')}</Text>
            {editor.suggestion ? <Text className="text-xs">{editor.suggestion}</Text> : null}
          </TwView>
        ) : null}
      </TwView>

      <AliasPreview state={editor.preview} />

      <Input
        label={tf('displayName')}
        value={form.displayName}
        maxLength={DISPLAY_NAME_MAX}
        placeholder={tf('displayNamePlaceholder')}
        onChangeText={(displayName) => update({ displayName })}
        error={editor.displayNameError}
      />

      <Select
        label={tf('category')}
        options={categoryItems}
        value={form.categoryId ?? NONE}
        onValueChange={(categoryId) => update({ categoryId: categoryId || undefined })}
        searchable
        searchPlaceholder={tf('searchCategory')}
        emptyLabel={tf('noCategories')}
        closeLabel={t('common.close')}
      />

      <TwView className="gap-1">
        <Select
          label={tf('transferTo')}
          options={accountItems}
          value={form.transferAccountId ?? NONE}
          onValueChange={(id) => update({ transferAccountId: id || null })}
          closeLabel={t('common.close')}
        />
        <Text className="px-1 text-xs text-on-surface-variant">{tf('transferToHint')}</Text>
      </TwView>

      <SwitchField
        label={tf('private')}
        hint={tf('privateHint')}
        checked={form.isPrivate || form.isProtected}
        disabled={form.isProtected}
        onCheckedChange={(isPrivate) => update({ isPrivate })}
      />

      {hasPin ? (
        <SwitchField
          label={tf('protected')}
          hint={tf('protectedHint')}
          checked={form.isProtected}
          onCheckedChange={(isProtected) => update({ isProtected })}
        />
      ) : (
        <TwView className="flex-row items-start gap-2 rounded-2xl bg-track p-3">
          <Icon icon={LockKeyhole} size={16} color="--on-surface-variant" />
          <Text className="flex-1 text-xs text-on-surface-variant">{`${tf('protectedNoPin')} ${tf('protectedCreatePin')}`}</Text>
        </TwView>
      )}

      <TwView className="rounded-2xl border border-outline px-3">
        <TwPressable
          accessibilityRole="button"
          accessibilityState={{ expanded: advanced }}
          onPress={() => setAdvanced((open) => !open)}
          className="min-h-11 flex-row items-center justify-between"
        >
          <Text weight="medium" className="text-sm">
            {tf('advanced')}
          </Text>
          <TwView style={advanced ? { transform: [{ rotate: '180deg' }] } : undefined}>
            <Icon icon={ChevronDown} size={16} color="--on-surface-variant" />
          </TwView>
        </TwPressable>
        {advanced ? (
          <TwView className="gap-4 pb-3">
            <TwView className="gap-1">
              <NumberInput
                allowNegative
                maxDigits={4}
                label={tf('priority')}
                value={form.priority}
                onValueChange={(priority) => update({ priority })}
                error={editor.priorityError}
              />
              <Text className="px-1 text-xs text-on-surface-variant">{tf('priorityHint')}</Text>
            </TwView>
            <SwitchField label={tf('active')} checked={form.active} onCheckedChange={(active) => update({ active })} />
          </TwView>
        ) : null}
      </TwView>
    </>
  );
}
