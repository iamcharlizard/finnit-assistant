'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { LockKeyhole } from 'lucide-react';

import { Input } from '@finnit/ui/components/ui/input';

import { SwitchField } from '@/components/finance/switch-field';
import {
  DISPLAY_NAME_MAX,
  type NameSubject,
  type RenameForm,
} from '@finnit/core/categorize/rename';

/** The bank's text, the automatic name, the own name and its privacy. */
export function NameSection({
  subject,
  name,
  onName,
  nameTooLong,
  byRule,
}: {
  subject: NameSubject;
  name: RenameForm;
  /** Typing the name also clears its "too long" error. */
  onName: (patch: Partial<RenameForm>) => void;
  nameTooLong: boolean;
  /** Private because of its automatic name (no switch then). */
  byRule: boolean;
}) {
  const tn = useTranslations('transaction.name');
  return (
    <>
      <dl className="flex flex-col gap-2 rounded-input bg-track p-3 text-xs">
        <div>
          <dt className="font-medium text-on-surface-variant">
            {tn('bankText')}
          </dt>
          <dd className="font-mono break-words text-on-background">
            {subject.original ?? tn('bankTextHidden')}
          </dd>
        </div>
        {subject.rule ? (
          <div>
            <dt className="font-medium text-on-surface-variant">
              {tn('automatic')}
            </dt>
            <dd className="flex flex-wrap items-center gap-1 text-on-background">
              {subject.rule.isProtected ? (
                <LockKeyhole aria-hidden className="size-3.5" />
              ) : null}
              {subject.rule.displayName}
              <Link
                href="/settings/aliases"
                className="font-medium text-brand-ink underline-offset-4 hover:underline"
              >
                {tn('seeRules')}
              </Link>
            </dd>
          </div>
        ) : null}
      </dl>

      <div className="flex flex-col gap-1">
        <Input
          label={tn('ownName')}
          value={name.displayName}
          maxLength={DISPLAY_NAME_MAX}
          autoComplete="off"
          placeholder={subject.rule?.displayName ?? tn('ownNamePlaceholder')}
          onChange={(e) => onName({ displayName: e.target.value })}
          error={
            nameTooLong ? tn('tooLong', { max: DISPLAY_NAME_MAX }) : undefined
          }
        />
        <p className="px-1 text-xs text-on-surface-variant">
          {subject.rule ? tn('ownNameHintRule') : tn('ownNameHint')}
        </p>
      </div>

      {byRule ? (
        <p className="flex items-start gap-2 rounded-input bg-track p-3 text-xs text-on-surface-variant">
          <LockKeyhole aria-hidden className="mt-0.5 size-4 shrink-0" />
          {tn(
            subject.rule?.isProtected
              ? 'privateByProtectedRule'
              : 'privateByRule',
            { name: subject.rule?.displayName ?? '' },
          )}
        </p>
      ) : (
        <SwitchField
          label={tn('private')}
          hint={tn('privateHint')}
          checked={name.isPrivate}
          onCheckedChange={(isPrivate) => onName({ isPrivate })}
        />
      )}
    </>
  );
}
