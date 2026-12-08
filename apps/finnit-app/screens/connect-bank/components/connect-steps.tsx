import * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import type { FieldValues, Site } from '@finnit/bank-connect';

import { useBankConnectFlow } from '@/hooks/use-bank-connect-flow';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';
import type { ConnectOrigin } from '../use-connect-origin';
import { BankPickerStep } from './bank-picker-step';
import { ConsentStep } from './consent-step';
import { CredentialsStep } from './credentials-step';
import { DoneStep } from './done-step';
import { ErrorStep } from './error-step';
import { LinkAccountsStep } from './link-accounts-step';
import { ProgressStep } from './progress-step';
import { TwofaStep } from './twofa-step';
import { WebOnlyStep } from './web-only-step';

/** Non-secret login values kept in memory to prefill the form after a failed attempt. */
type RememberedLogin = { siteId: string; values: Record<string, string> };

/**
 * The current step of the shared BankConnectFlow. Bank credentials stay in
 * component state (memory only) and go from the device straight to Syncfy;
 * leaving the screen discards them and cancels any login in progress.
 */
export function ConnectSteps({ origin, onLeave }: { origin: ConnectOrigin; onLeave: () => void }) {
  const t = useTranslations('bankConnect');
  const router = useRouter();
  const { flow, step } = useBankConnectFlow();
  const [remembered, setRemembered] = React.useState<RememberedLogin | null>(null);

  // Linked: lists on screen (accounts, history, Inicio) and the widget reload.
  const done = step.name === 'done';
  React.useEffect(() => {
    if (!done) return;
    emitTransactionsChanged();
    requestWidgetSync();
  }, [done]);

  function pickAnother() {
    setRemembered(null);
    flow.back();
  }

  function submitCredentials(site: Site, values: FieldValues) {
    // Keep only non-password values (e.g. the username) to prefill a retry.
    const keep: Record<string, string> = {};
    for (const field of site.credentials) {
      const value = values[field.name];
      if (field.type !== 'password' && value !== undefined) keep[field.name] = String(value);
    }
    setRemembered({ siteId: site.id_site, values: keep });
    void flow.submitCredentials(values);
  }

  switch (step.name) {
    case 'consent':
      return <ConsentStep onAccept={() => void flow.acceptConsent()} onCancel={onLeave} />;
    case 'loading':
      return <ProgressStep message={step.message} />;
    case 'pickBank':
      return (
        <BankPickerStep
          search={(query) => flow.search(query)}
          onSelect={(site) => {
            setRemembered(null);
            flow.selectBank(site);
          }}
        />
      );
    case 'credentials':
      return (
        <CredentialsStep
          key={step.site.id_site}
          site={step.site}
          errors={step.errors}
          message={step.message}
          initialValues={remembered?.siteId === step.site.id_site ? remembered.values : undefined}
          onSubmit={(values) => submitCredentials(step.site, values)}
          onChangeBank={pickAnother}
        />
      );
    case 'connecting':
      return <ProgressStep title={step.site.name} message={step.status.message} hint={t('app.connectingHint')} />;
    case 'twofa':
      return (
        <TwofaStep
          key={step.fields.map((f) => f.name).join()}
          site={step.site}
          fields={step.fields}
          errors={step.errors}
          onSubmit={(values) => flow.submitTwofa(values)}
        />
      );
    case 'linkAccounts':
      return (
        <LinkAccountsStep bank={step.bank} message={step.message} onSubmit={(choices) => void flow.linkAccounts(choices)} />
      );
    case 'done':
      return (
        <DoneStep
          bank={step.bank}
          linked={step.linked}
          origin={origin}
          onFinish={onLeave}
          onSeeMovements={() => router.dismissTo('/history')}
        />
      );
    case 'needsWidget':
      return (
        <WebOnlyStep
          siteName={step.site.name}
          startedLogin={Boolean(step.idCredential)}
          onPickAnother={pickAnother}
          onClose={onLeave}
        />
      );
    case 'error':
      return <ErrorStep message={step.message} canRetry={step.canRetry} onRetry={pickAnother} onClose={onLeave} />;
  }
}
