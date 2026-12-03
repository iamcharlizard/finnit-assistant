'use client';

import * as React from 'react';
import { CircleCheck, Loader2, Send } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import { Input } from '@finnit/ui/components/ui/input';
import { Label } from '@finnit/ui/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@finnit/ui/components/ui/select';
import { Textarea } from '@finnit/ui/components/ui/textarea';

import { sendSupportRequest } from '@/app/support-actions';
import {
  SUPPORT_HONEYPOT_FIELD,
  SUPPORT_IDLE,
  SUPPORT_MESSAGE_MAX,
  SUPPORT_NAME_MAX,
  SUPPORT_TOPICS,
  type SupportField,
  type SupportState,
} from '@/lib/support/form';

/**
 * "Escríbenos": name, email, topic and message, sent to the API. Signed-in
 * visitors get their name and email filled in.
 */
export function SupportForm({
  defaultName = '',
  defaultEmail = '',
}: {
  defaultName?: string;
  defaultEmail?: string;
}) {
  const t = useTranslations('support.form');
  const tt = useTranslations('support.topics');
  const [state, action, pending] = React.useActionState(
    sendSupportRequest,
    SUPPORT_IDLE,
  );
  // "Enviar otro mensaje" hides this answer and starts a new, empty form
  // (keeping the name and email); the next answer shows again.
  const [dismissed, setDismissed] = React.useState<SupportState | null>(null);
  const [round, setRound] = React.useState(0);
  const id = React.useId();

  const failed = state.status === 'error' ? state : null;
  const values = failed?.values;
  const [length, setLength] = React.useState(values?.message.length ?? 0);
  const fieldError = (field: SupportField) => {
    const error = failed?.fields[field];
    return error ? t(`errors.${field}.${error}`) : undefined;
  };

  if (state.status === 'success' && state !== dismissed) {
    return (
      <div
        role="status"
        className="flex flex-col items-start gap-4 rounded-2xl border border-ai/40 bg-ai/10 px-5 py-5"
      >
        <p className="flex items-center gap-3 text-base font-semibold text-on-background">
          <CircleCheck aria-hidden className="size-5 shrink-0 text-ai-ink" />
          {t('successTitle')}
        </p>
        <p className="text-sm text-on-background">{t('successDescription')}</p>
        <Button
          variant="outline"
          onClick={() => {
            setDismissed(state);
            setRound((r) => r + 1);
            setLength(0);
          }}
        >
          {t('sendAnother')}
        </Button>
      </div>
    );
  }

  return (
    <form
      key={round}
      action={action}
      noValidate
      className="flex flex-col gap-5"
    >
      <div className="grid gap-5 @2xl:grid-cols-2">
        <Input
          name="name"
          label={t('name')}
          autoComplete="name"
          maxLength={SUPPORT_NAME_MAX}
          required
          defaultValue={values?.name ?? defaultName}
          error={fieldError('name')}
        />
        <Input
          name="email"
          type="email"
          inputMode="email"
          label={t('email')}
          autoComplete="email"
          required
          defaultValue={values?.email ?? defaultEmail}
          error={fieldError('email')}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-topic`}>{t('topic')}</Label>
        <Select name="topic" defaultValue={values?.topic || undefined}>
          <SelectTrigger
            id={`${id}-topic`}
            aria-invalid={fieldError('topic') ? true : undefined}
            aria-describedby={
              fieldError('topic') ? `${id}-topic-error` : undefined
            }
            className="min-h-11 w-full"
          >
            <SelectValue placeholder={t('topicPlaceholder')} />
          </SelectTrigger>
          <SelectContent>
            {SUPPORT_TOPICS.map((topic) => (
              <SelectItem key={topic} value={topic}>
                {tt(topic)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {fieldError('topic') ? (
          <p id={`${id}-topic-error`} className="text-[13px] text-expense">
            {fieldError('topic')}
          </p>
        ) : null}
      </div>
      <Textarea
        name="message"
        label={t('message')}
        rows={6}
        maxLength={SUPPORT_MESSAGE_MAX}
        required
        defaultValue={values?.message}
        onChange={(e) => setLength(e.target.value.length)}
        error={fieldError('message')}
        hint={t('messageHint', {
          count: length,
          max: SUPPORT_MESSAGE_MAX,
        })}
      />
      {/* Hidden from people; bots that fill every field reveal themselves. */}
      <input
        type="text"
        name={SUPPORT_HONEYPOT_FIELD}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        className="absolute -left-[9999px] size-px opacity-0"
      />
      {failed?.error ? (
        <p role="alert" className="text-sm text-expense">
          {t(`errors.${failed.error}`)}
        </p>
      ) : null}
      <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center">
        <Button type="submit" size="lg" disabled={pending} className="min-h-12">
          {pending ? (
            <Loader2 aria-hidden className="animate-spin" />
          ) : (
            <Send aria-hidden />
          )}
          {pending ? t('submitting') : t('submit')}
        </Button>
        <p className="text-xs text-on-surface-variant">{t('note')}</p>
      </div>
    </form>
  );
}
