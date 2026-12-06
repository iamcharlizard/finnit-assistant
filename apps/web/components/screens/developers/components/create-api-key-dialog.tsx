'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import { Checkbox } from '@finnit/ui/components/ui/checkbox';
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
import { Label } from '@finnit/ui/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@finnit/ui/components/ui/select';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import {
  API_KEY_EXPIRY_DAYS,
  API_KEY_NAME_MAX_LENGTH,
  emptyApiKeyForm,
  expiryValue,
  parseExpiry,
  validateApiKeyForm,
  type ApiKeyForm,
  type ApiKeyScope,
  type CreatedApiKey,
} from '@finnit/core/developers/request';
import { expiryLabel, scopeOptions } from '@finnit/core/developers/view';
import { GraphqlRequestError } from '@finnit/core/graphql/request';

import { createApiKey } from '@/lib/developers/api';
import { useLocalizer } from '@/lib/i18n/client';

/** A new API key: name, scopes (with what each allows) and expiry. Mounted while open. */
export function CreateApiKeyDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (created: CreatedApiKey) => void;
}) {
  const exit = useDialogExit();
  const localizer = useLocalizer();
  const t = useTranslations('developers.create');
  const [form, setForm] = React.useState<ApiKeyForm>(emptyApiKeyForm);
  const [submitted, setSubmitted] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const expiryId = React.useId();
  const errors = validateApiKeyForm(form);
  const shown = submitted ? errors : {};

  const toggleScope = (scope: ApiKeyScope, on: boolean) =>
    setForm((current) => ({
      ...current,
      scopes: on
        ? [...current.scopes.filter((s) => s !== scope), scope]
        : current.scopes.filter((s) => s !== scope),
    }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(errors).length) return;
    setSaving(true);
    setError(null);
    try {
      const created = await createApiKey(form);
      exit.after(onCreated)(created);
    } catch (cause) {
      // The API's own message when it refused (e.g. too many keys).
      setError(
        cause instanceof GraphqlRequestError && cause.fromApi
          ? cause.message
          : t('failed'),
      );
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
        closeLabel={localizer.t('common.close')}
        className="sm:max-w-lg"
      >
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>{t('description')}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <Input
              label={t('name')}
              placeholder={t('namePlaceholder')}
              value={form.name}
              maxLength={API_KEY_NAME_MAX_LENGTH + 10}
              autoFocus
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              error={
                shown.name
                  ? t(`errors.${shown.name}`, { max: API_KEY_NAME_MAX_LENGTH })
                  : undefined
              }
            />
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 px-1 text-sm font-medium text-on-background">
                {t('scopes')}
              </legend>
              {scopeOptions(localizer).map((option) => {
                const id = `scope-${option.scope}`;
                return (
                  <div key={option.scope} className="flex items-start gap-3 px-1">
                    <Checkbox
                      id={id}
                      className="mt-0.5"
                      checked={form.scopes.includes(option.scope)}
                      onCheckedChange={(on) => toggleScope(option.scope, on === true)}
                    />
                    <label htmlFor={id} className="flex cursor-pointer flex-col gap-0.5">
                      <span className="text-sm font-medium text-on-background">
                        {option.label}
                      </span>
                      <span className="text-xs text-on-surface-variant">
                        {option.description}
                      </span>
                    </label>
                  </div>
                );
              })}
              {shown.scopes ? (
                <p role="alert" className="px-1 text-xs text-expense">
                  {t(`errors.${shown.scopes}`)}
                </p>
              ) : null}
            </fieldset>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={expiryId} className="px-1">
                {t('expiry')}
              </Label>
              <Select
                value={expiryValue(form.expiresInDays)}
                onValueChange={(value) =>
                  setForm({ ...form, expiresInDays: parseExpiry(value) })
                }
              >
                <SelectTrigger id={expiryId}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {API_KEY_EXPIRY_DAYS.map((days) => (
                    <SelectItem key={expiryValue(days)} value={expiryValue(days)}>
                      {expiryLabel(days, localizer)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {error ? (
              <p role="alert" className="text-[13px] text-expense">
                {error}
              </p>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={saving}>
                {localizer.t('common.cancel')}
              </Button>
            </DialogClose>
            <Button type="submit" variant="secondary" disabled={saving}>
              {saving ? t('creating') : t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
