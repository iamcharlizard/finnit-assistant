'use client';

import * as React from 'react';

import type { DevelopersData } from '@finnit/core/developers/request';

import { loadDevelopersData } from '@/lib/developers/api';

import { ApiKeysCard } from './components/api-keys-card';
import { SessionsCard } from './components/sessions-card';
import { UsageCard } from './components/usage-card';

/**
 * Ajustes → Desarrolladores: API keys (create, revoke), where the account
 * is signed in with the phones that get its pushes (test push, close a
 * session) and how to call the REST API. After a change it reloads its data
 * from the browser.
 */
export function DevelopersScreen({
  data: initial,
  apiUrl,
}: {
  data: DevelopersData;
  /** The API's public address, for the curl examples and the docs link. */
  apiUrl: string;
}) {
  const [data, setData] = React.useState(initial);
  const reload = React.useCallback(async () => {
    try {
      setData(await loadDevelopersData());
    } catch {
      // The change already happened; the page shows it on the next visit.
    }
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <ApiKeysCard keys={data.keys} onChanged={reload} />
      <SessionsCard
        sessions={data.sessions}
        devices={data.devices}
        onChanged={reload}
      />
      <UsageCard apiUrl={apiUrl} />
    </div>
  );
}
