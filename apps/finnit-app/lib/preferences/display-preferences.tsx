import * as React from 'react';

import {
  parseCompactTransfers,
  parseShowSyncMode,
  serializeSwitch,
  type DisplayPreferences,
} from '@finnit/core/preferences/display';

import { readItem, writeItem } from '@/lib/session/storage';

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
 * Settings → Movimientos display switches on this device (the web's
 * DisplayPreferencesProvider): "Modo compacto en transferencias" and
 * "Mostrar modo de sincronización", kept in secure storage.
 */
export function DisplayPreferencesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [compactTransfers, setCompact] = React.useState(() =>
    parseCompactTransfers(readItem('compactTransfers')),
  );
  const [showSyncMode, setShowSync] = React.useState(() =>
    parseShowSyncMode(readItem('showSyncMode')),
  );

  const value = React.useMemo<DisplayPreferencesValue>(
    () => ({
      compactTransfers,
      showSyncMode,
      setCompactTransfers: (on) => {
        setCompact(on);
        void writeItem('compactTransfers', serializeSwitch(on));
      },
      setShowSyncMode: (on) => {
        setShowSync(on);
        void writeItem('showSyncMode', serializeSwitch(on));
      },
    }),
    [compactTransfers, showSyncMode],
  );

  return (
    <DisplayPreferencesContext.Provider value={value}>
      {children}
    </DisplayPreferencesContext.Provider>
  );
}

export function useDisplayPreferences(): DisplayPreferencesValue {
  return React.useContext(DisplayPreferencesContext);
}
