'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { MonitorSmartphone, Send } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@finnit/ui/components/ui/card';
import { toast } from '@finnit/ui/components/ui/toaster';

import type {
  PushDeviceInfo,
  SessionInfo,
} from '@finnit/core/developers/request';
import {
  looseDevices,
  pushDeviceCount,
  sessionViews,
  testPushOutcome,
  type SessionView,
  type TestPushOutcome,
} from '@finnit/core/developers/view';

import {
  ConfirmDialog,
  type ConfirmRequest,
} from '@/components/admin/confirm-dialog';
import { revokeSession, sendTestPush } from '@/lib/developers/api';
import { useLocalizer } from '@/lib/i18n/client';

import { DeviceRow } from './device-row';
import { SessionItem } from './session-item';
import { TestResults } from './test-results';

/**
 * Where the account is signed in (this session first) and the phones that
 * get its pushes: a test push to one or all of them, and closing another
 * session.
 */
export function SessionsCard({
  sessions,
  devices,
  onChanged,
}: {
  sessions: SessionInfo[];
  devices: PushDeviceInfo[];
  onChanged: () => Promise<void>;
}) {
  const localizer = useLocalizer();
  const t = useTranslations('developers');
  const [sendingTo, setSendingTo] = React.useState<string | null>(null);
  const [outcome, setOutcome] = React.useState<TestPushOutcome | null>(null);
  const [confirm, setConfirm] = React.useState<ConfirmRequest | null>(null);
  const views = React.useMemo(
    () => sessionViews(sessions, localizer),
    [sessions, localizer],
  );
  const loose = React.useMemo(
    () => looseDevices(devices, sessions, localizer),
    [devices, sessions, localizer],
  );
  const deviceCount = pushDeviceCount(devices, sessions);

  async function sendTest(deviceId: string | null) {
    const titles = Object.fromEntries(
      [...views.flatMap((v) => v.devices), ...loose].map((d) => [d.id, d.title]),
    );
    setSendingTo(deviceId ?? 'all');
    setOutcome(null);
    try {
      const results = await sendTestPush(deviceId, {
        title: t('test.title'),
        body: t('test.body'),
      });
      const next = testPushOutcome(results, titles, localizer);
      setOutcome(next);
      if (next.ok) toast.success(next.message);
      else toast.error(next.message);
    } catch {
      toast.error(t('test.failed'));
    } finally {
      setSendingTo(null);
    }
  }

  const askRevoke = (session: SessionView) =>
    setConfirm({
      title: t('sessions.confirmRevoke.title', { name: session.title }),
      description: t('sessions.confirmRevoke.description'),
      confirmLabel: t('sessions.confirmRevoke.confirm'),
      destructive: true,
      onConfirm: () => {
        setConfirm(null);
        revokeSession(session.id)
          .then(() => {
            toast.success(t('sessions.revoked'));
            return onChanged();
          })
          .catch(() => toast.error(t('sessions.revokeFailed')));
      },
    });

  return (
    <Card>
      <CardHeader className="flex-col @2xl:flex-row">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle className="flex items-center gap-2">
            <MonitorSmartphone aria-hidden className="size-5 text-highlight" />
            {t('sessions.title')}
          </CardTitle>
          <CardDescription>{t('sessions.description')}</CardDescription>
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={deviceCount === 0 || sendingTo !== null}
          onClick={() => void sendTest(null)}
        >
          <Send className="size-4" />
          {sendingTo === 'all' ? t('test.sending') : t('sessions.sendTestAll')}
        </Button>
      </CardHeader>
      {deviceCount === 0 ? (
        <p className="text-sm text-on-surface-variant">{t('sessions.noPushDevices')}</p>
      ) : null}
      {outcome ? <TestResults outcome={outcome} /> : null}
      {views.length === 0 ? (
        <p className="text-sm text-on-surface-variant">{t('sessions.empty')}</p>
      ) : (
        <ul className="grid gap-3 @4xl:grid-cols-2">
          {views.map((session) => (
            <SessionItem
              key={session.id}
              session={session}
              sendingTo={sendingTo}
              busy={sendingTo !== null}
              onSendTest={(id) => void sendTest(id)}
              onRevoke={() => askRevoke(session)}
            />
          ))}
        </ul>
      )}
      {loose.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="px-1 text-sm font-semibold text-on-background">
            {t('sessions.looseDevices')}
          </h3>
          <ul className="flex flex-col gap-2">
            {loose.map((device) => (
              <DeviceRow
                key={device.id}
                device={device}
                sending={sendingTo === device.id}
                disabled={sendingTo !== null}
                onSendTest={() => void sendTest(device.id)}
              />
            ))}
          </ul>
        </div>
      ) : null}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </Card>
  );
}
