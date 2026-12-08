'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, LockKeyhole, Sparkles } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@finnit/ui/components/ui/button';
import { Combobox } from '@finnit/ui/components/ui/combobox';
import { Input } from '@finnit/ui/components/ui/input';
import { NumberInput } from '@finnit/ui/components/ui/number-input';

import { SwitchField } from '@/components/finance/switch-field';
import { SelectField } from '@/components/recurring/select-field';
import { useSessionUser } from '@/components/session-provider';
import { DISPLAY_NAME_MAX, PATTERN_MAX } from '@finnit/core/aliases/form';
import { MATCH_TYPES } from '@finnit/core/aliases/types';
import type { CategorizeCategory } from '@finnit/core/categorize/types';
import { useLocalizer } from '@/lib/i18n/client';
import { categoryOptions } from '@finnit/core/new-entry/options';
import { AliasPreview } from './alias-preview';
import type { AliasEditor } from './use-alias-editor';

/** The select's value for "Ninguna" (Radix Select can't use ''). */
const NO_ACCOUNT = 'none';

/**
 * The fields of an automatic name: how it matches, the pattern (with the
 * AI suggestion and the live preview), its name, category, privacy and
 * PIN protection, the account its movements go to ("Va a mi cuenta",
 * when `accounts` is given) and the advanced options. `showCategory`
 * false: the caller sets the category (the movement's editor uses the
 * movement's).
 */
export function AliasFields({
  editor,
  categories,
  accounts,
  showCategory = true,
}: {
  editor: AliasEditor;
  categories: CategorizeCategory[];
  /** Account id → name: shows "Va a mi cuenta (opcional)". */
  accounts?: Record<string, string>;
  showCategory?: boolean;
}) {
  const { t, locale } = useLocalizer();
  const tf = useTranslations('aliases.form');
  const { privacy } = useSessionUser();
  const { form, update } = editor;
  const categoryItems = React.useMemo(
    () => categoryOptions(categories, 'any', locale),
    [categories, locale],
  );
  const accountItems = React.useMemo(
    () => [
      { value: NO_ACCOUNT, label: tf('transferToNone') },
      ...Object.entries(accounts ?? {}).map(([value, label]) => ({
        value,
        label,
      })),
    ],
    [accounts, tf],
  );

  return (
    <>
      <SelectField
        label={tf('matchType')}
        value={form.matchType}
        options={MATCH_TYPES.map((value) => ({
          value,
          label: t(`aliases.matchTypes.${value}`),
        }))}
        onChange={(matchType) => update({ matchType })}
        hint={tf(`matchTypeHints.${form.matchType}`)}
      />

      <div className="flex flex-col gap-1">
        <Input
          label={tf('pattern')}
          value={form.pattern}
          maxLength={PATTERN_MAX}
          autoComplete="off"
          spellCheck={false}
          className={form.matchType === 'regex' ? 'font-mono' : undefined}
          onChange={(e) => update({ pattern: e.target.value })}
          error={editor.patternError}
        />
        <p className="px-1 text-xs text-on-surface-variant">
          {tf('patternHint')}
        </p>
        {editor.examples.length ? (
          <div className="flex flex-col gap-1 px-1 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              disabled={editor.suggesting}
              onClick={editor.suggestPattern}
            >
              <Sparkles aria-hidden />
              {editor.suggesting
                ? tf('suggestion.running')
                : tf('suggestion.button')}
            </Button>
            <p className="text-[11px] text-on-surface-variant">
              {tf('suggestion.privacy')}
            </p>
            {editor.suggestion ? (
              <p role="status" className="text-xs text-on-background">
                {editor.suggestion}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <AliasPreview state={editor.preview} />

      <Input
        label={tf('displayName')}
        value={form.displayName}
        maxLength={DISPLAY_NAME_MAX}
        autoComplete="off"
        placeholder={tf('displayNamePlaceholder')}
        onChange={(e) => update({ displayName: e.target.value })}
        error={editor.displayNameError}
      />

      {showCategory ? (
        <>
          <Combobox
            label={tf('category')}
            options={categoryItems}
            value={form.categoryId}
            onChange={(categoryId) => update({ categoryId })}
            placeholder={tf('categoryPlaceholder')}
            searchPlaceholder={tf('searchCategory')}
            emptyText={tf('noCategories')}
            clearable
          />
          <Link
            href="/settings/categories"
            className="-mt-3 self-start px-1 text-xs font-medium text-brand-ink underline-offset-4 hover:underline"
          >
            {tf('createCategory')}
          </Link>
        </>
      ) : null}

      {accounts ? (
        <SelectField
          label={tf('transferTo')}
          value={form.transferAccountId ?? NO_ACCOUNT}
          options={accountItems}
          onChange={(id) =>
            update({ transferAccountId: id === NO_ACCOUNT ? null : id })
          }
          hint={tf('transferToHint')}
        />
      ) : null}

      <SwitchField
        label={tf('private')}
        hint={tf('privateHint')}
        checked={form.isPrivate || form.isProtected}
        disabled={form.isProtected}
        onCheckedChange={(isPrivate) => update({ isPrivate })}
      />

      {privacy?.hasPin ? (
        <SwitchField
          label={tf('protected')}
          hint={tf('protectedHint')}
          checked={form.isProtected}
          onCheckedChange={(isProtected) => update({ isProtected })}
        />
      ) : (
        <p className="flex items-start gap-2 rounded-input bg-track p-3 text-xs text-on-surface-variant">
          <LockKeyhole aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            {tf('protectedNoPin')}{' '}
            <Link
              href="/settings"
              className="font-medium text-brand-ink underline-offset-4 hover:underline"
            >
              {tf('protectedCreatePin')}
            </Link>
          </span>
        </p>
      )}

      <details className="group rounded-input border border-outline px-3 py-2">
        <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between text-sm font-medium text-on-background">
          {tf('advanced')}
          <ChevronDown
            aria-hidden
            className="size-4 transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="flex flex-col gap-4 pt-3 pb-1">
          <div className="flex flex-col gap-1">
            <NumberInput
              allowNegative
              maxDigits={4}
              label={tf('priority')}
              value={form.priority}
              onValueChange={(value) => update({ priority: value })}
              error={editor.priorityError}
            />
            <p className="px-1 text-xs text-on-surface-variant">
              {tf('priorityHint')}
            </p>
          </div>
          <SwitchField
            label={tf('active')}
            checked={form.active}
            onCheckedChange={(active) => update({ active })}
          />
        </div>
      </details>
    </>
  );
}
