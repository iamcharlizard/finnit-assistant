'use client';

import { useTranslations } from 'next-intl';
import { ChevronDown, Wand2 } from 'lucide-react';

import { cn } from '@finnit/ui/lib/utils';

import { AliasFields } from '@/components/aliases/alias-fields';
import type { AliasEditor } from '@/components/aliases/use-alias-editor';
import type { DetailCategory } from '@finnit/core/transaction-detail/types';

/** "Crear un nombre automático": a section that opens inside the form. */
export function RuleSection({
  open,
  onToggle,
  disabled,
  editor,
  categories,
  dropsOwnName,
}: {
  open: boolean;
  onToggle: () => void;
  disabled: boolean;
  editor: AliasEditor;
  categories: DetailCategory[];
  /** The movement has (or is getting) its own name, which the rule replaces. */
  dropsOwnName: boolean;
}) {
  const tn = useTranslations('transaction.name');
  return (
    <section
      className={cn(
        'flex flex-col gap-4 rounded-input border border-outline p-3',
        open && 'border-brand/40 bg-brand/5',
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls="rule-section"
        disabled={disabled}
        onClick={onToggle}
        className="flex min-h-9 w-full items-center gap-2 text-left text-sm font-medium text-on-background disabled:opacity-60"
      >
        <Wand2 aria-hidden className="size-4 shrink-0" />
        <span className="flex-1">{tn('makeRule')}</span>
        <ChevronDown
          aria-hidden
          className={cn(
            'size-4 shrink-0 transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>
      {open ? (
        <div id="rule-section" className="flex flex-col gap-5">
          <p className="text-xs text-on-surface-variant">
            {tn('makeRuleHint')} {dropsOwnName ? tn('ruleDropsOwn') : null}
          </p>
          <AliasFields
            editor={editor}
            categories={categories}
            showCategory={false}
          />
          <p className="-mt-2 px-1 text-xs text-on-surface-variant">
            {tn('ruleCategory')}
          </p>
        </div>
      ) : (
        <p className="-mt-3 text-xs text-on-surface-variant">
          {tn('makeRuleHint')}
        </p>
      )}
    </section>
  );
}
