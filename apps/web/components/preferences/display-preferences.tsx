'use client';

import * as React from 'react';

import {
  COMPACT_TRANSFERS_COOKIE,
  SHOW_SYNC_MODE_COOKIE,
  serializeSwitch,
  type DisplayPreferences,
} from '@finnit/core/preferences/display';
import { preferenceCookie } from '@finnit/core/theme/app-theme';

interface DisplayPreferencesValue extends DisplayPreferences {
  setCompactTransfers: (on: boolean) => void;
  setShowSyncMode: (on: boolean) => void;
}

const DisplayPreferencesContext = React.createContext<DisplayPreferencesValue>({
  compactTransfers: false,
  showSyncMode: true,
  setCompactTransfers: () => {},
  setShowSyncMode: () => {},
});

/**
 * Settings → Movimientos display switches for this browser ("Modo
 * compacto en transferencias", "Mostrar modo de sincronización"). Starts
 * from the cookies the server read, so the first render already follows them.
 */
export function DisplayPreferencesProvider({
  initial,
  children,
}: {
  initial: DisplayPreferences;
  children: React.ReactNode;
}) {
  const [compactTransfers, setCompact] = React.useState(
    initial.compactTransfers,
  );
  const [showSyncMode, setShowSync] = React.useState(initial.showSyncMode);

  const value = React.useMemo<DisplayPreferencesValue>(
    () => ({
      compactTransfers,
      showSyncMode,
      setCompactTransfers: (on) => {
        setCompact(on);
        document.cookie = preferenceCookie(
          COMPACT_TRANSFERS_COOKIE,
          serializeSwitch(on),
        );
      },
      setShowSyncMode: (on) => {
        setShowSync(on);
        document.cookie = preferenceCookie(
          SHOW_SYNC_MODE_COOKIE,
          serializeSwitch(on),
        );
      },
    }),
    [compactTransfers, showSyncMode],
  );

  return (
    <DisplayPreferencesContext value={value}>
      {children}
    </DisplayPreferencesContext>
  );
}

export function useDisplayPreferences(): DisplayPreferencesValue {
  return React.use(DisplayPreferencesContext);
}
