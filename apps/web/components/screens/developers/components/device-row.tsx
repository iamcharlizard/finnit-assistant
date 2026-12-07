'use client';

import { useTranslations } from 'next-intl';
import { BellRing, Send } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';

import type { DeviceView } from '@finnit/core/developers/view';

/** A phone that gets the user's pushes, with "Enviar prueba". */
export function DeviceRow({
  device,
  sending,
  disabled,
  onSendTest,
}: {
  device: DeviceView;
  sending: boolean;
  disabled: boolean;
  onSendTest: () => void;
}) {
  const t = useTranslations('developers');
  return (
    <li className="flex flex-col gap-2 rounded-xl bg-track/50 p-3 @2xl:flex-row @2xl:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <BellRing aria-hidden className="mt-0.5 size-4 shrink-0 text-highlight" />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium text-on-background">
            {device.title}
          </span>
          <span className="text-xs text-on-surface-variant">
            {[device.detail, device.lastSeen].filter(Boolean).join(' · ')}
          </span>
        </div>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        aria-label={t('sessions.sendTestLabel', { name: device.title })}
        onClick={onSendTest}
      >
        <Send className="size-4" />
        {sending ? t('test.sending') : t('sessions.sendTest')}
      </Button>
    </li>
  );
}
