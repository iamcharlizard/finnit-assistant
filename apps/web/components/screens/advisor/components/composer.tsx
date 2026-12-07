'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { ArrowUp, Square } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { cn } from '@finnit/ui/lib/utils';

/** Longest message the composer takes. */
const MAX_LENGTH = 2000;

export interface ComposerHandle {
  /** Puts text in the box (a "prefill" suggestion) and focuses it. */
  fill: (text: string) => void;
}

/**
 * The message box: Enter sends, Shift+Enter starts a new line. While a turn
 * runs, the send button becomes "Detener". `disabledReason` (no
 * connection, no messages left) disables it and says why.
 */
export function Composer({
  ref,
  busy,
  disabledReason,
  hint,
  onSend,
  onStop,
}: {
  ref?: React.Ref<ComposerHandle>;
  busy: boolean;
  disabledReason: string | null;
  /** "Te quedan 3 mensajes hoy". */
  hint: string | null;
  onSend: (text: string) => void;
  onStop: () => void;
}) {
  const t = useTranslations('advisor');
  const [text, setText] = React.useState('');
  const areaRef = React.useRef<HTMLTextAreaElement>(null);
  const disabled = disabledReason !== null;
  const canSend = !busy && !disabled && text.trim().length > 0;

  React.useImperativeHandle(ref, () => ({
    fill(value: string) {
      setText(value);
      requestAnimationFrame(() => {
        const area = areaRef.current;
        if (!area) return;
        area.focus();
        area.setSelectionRange(value.length, value.length);
      });
    },
  }));

  // Grows with the text up to a few lines.
  React.useLayoutEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    area.style.height = 'auto';
    area.style.height = `${Math.min(area.scrollHeight, 192)}px`;
  }, [text]);

  function submit() {
    if (!canSend) return;
    onSend(text.trim());
    setText('');
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex flex-col gap-1.5"
    >
      <div
        className={cn(
          'glass flex items-end gap-2 rounded-[24px] border border-glass-border bg-glass p-2 pl-4 shadow-elevation',
          'focus-within:ring-[3px] focus-within:ring-ring/50',
          disabled && 'opacity-70',
        )}
      >
        <textarea
          ref={areaRef}
          rows={1}
          value={text}
          maxLength={MAX_LENGTH}
          disabled={disabled}
          placeholder={disabledReason ?? t('composerPlaceholder')}
          aria-label={t('composerPlaceholder')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          className="max-h-48 min-h-10 flex-1 resize-none bg-transparent py-2 text-sm text-on-background outline-none placeholder:text-on-surface-variant disabled:cursor-not-allowed"
        />
        {busy ? (
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            onClick={onStop}
            aria-label={t('stop')}
            title={t('stop')}
          >
            <Square aria-hidden className="size-3.5 fill-current" />
          </Button>
        ) : (
          <Button
            type="submit"
            size="icon-sm"
            disabled={!canSend}
            aria-label={t('send')}
            title={t('send')}
          >
            <ArrowUp aria-hidden />
          </Button>
        )}
      </div>
      {hint || disabledReason ? (
        <p
          role="status"
          className={cn(
            'px-4 text-[11px]',
            disabledReason ? 'text-expense' : 'text-on-surface-variant',
          )}
        >
          {disabledReason ?? hint}
        </p>
      ) : null}
    </form>
  );
}
