'use client';

import { useTranslations } from 'next-intl';
import {
  Globe,
  LogOut,
  MonitorSmartphone,
  Smartphone,
  type LucideIcon,
} from 'lucide-react';

import { Badge } from '@finnit/ui/components/ui/badge';
import { Button } from '@finnit/ui/components/ui/button';

import type { ClientKind, SessionView } from '@finnit/core/developers/view';

import { DeviceRow } from './device-row';

const CLIENT_ICONS: Record<ClientKind, LucideIcon> = {
  web: Globe,
  ios: Smartphone,
  android: Smartphone,
  other: MonitorSmartphone,
};

/** One place the account is signed in, with the phones it registered for pushes. */
export function SessionItem({
  session,
  sendingTo,
  busy,
  onSendTest,
  onRevoke,
}: {
  session: SessionView;
  /** The device a test is going to right now ('all' while sending to every one). */
  sendingTo: string | null;
  busy: boolean;
  onSendTest: (deviceId: string) => void;
  onRevoke: () => void;
}) {
  const t = useTranslations('developers.sessions');
  const Icon = CLIENT_ICONS[session.client];
  return (
    <li className="flex flex-col gap-3 rounded-card border border-outline bg-surface p-4">
      <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-start">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-track text-on-background">
            <Icon aria-hidden className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate font-semibold text-on-background">
                {session.title}
              </span>
              {session.current ? <Badge variant="brand">{t('current')}</Badge> : null}
            </div>
            <span className="text-xs text-on-surface-variant">{session.detail}</span>
            <span className="text-xs text-on-surface-variant">
              {t('lastSeen', { when: session.lastSeen })}
            </span>
          </div>
        </div>
        {session.canRevoke ? (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            aria-label={t('revokeLabel', { name: session.title })}
            onClick={onRevoke}
          >
            <LogOut className="size-4" /> {t('revoke')}
          </Button>
        ) : null}
      </div>
      {session.devices.length ? (
        <div className="flex flex-col gap-2">
          <span className="px-1 text-xs font-medium text-on-surface-variant">
            {t('devices')}
          </span>
          <ul className="flex flex-col gap-2">
            {session.devices.map((device) => (
              <DeviceRow
                key={device.id}
                device={device}
                sending={sendingTo === device.id}
                disabled={busy}
                onSendTest={() => onSendTest(device.id)}
              />
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}
