'use client';

import { useTranslations } from 'next-intl';

import { Input } from '@finnit/ui/components/ui/input';

import { SwitchField } from '@/components/finance/switch-field';

/** "Recordar": the text future bank movements are recognized by. */
export function RememberField({
  remember,
  pattern,
  hint,
  onRemember,
  onPattern,
}: {
  remember: boolean;
  pattern: string;
  hint: string;
  onRemember: (remember: boolean) => void;
  onPattern: (pattern: string) => void;
}) {
  const tc = useTranslations('transfers.convert');
  return (
    <div className="flex flex-col gap-2">
      <SwitchField
        label={tc('remember')}
        hint={hint}
        checked={remember}
        onCheckedChange={onRemember}
      />
      {remember ? (
        <Input
          label={tc('pattern')}
          value={pattern}
          maxLength={200}
          autoComplete="off"
          onChange={(e) => onPattern(e.target.value)}
        />
      ) : null}
    </div>
  );
}
