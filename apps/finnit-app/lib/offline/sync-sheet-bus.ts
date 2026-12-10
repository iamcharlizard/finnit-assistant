import * as React from 'react';

/*
 * The sync sheet opened from anywhere (a sync toast's "Revisar" /
 * "Resolver"): `SyncSheetHost`, mounted once behind the session, shows it.
 * A request made while no host listens waits until one mounts.
 */
const listeners = new Set<() => void>();
let pendingOpen = false;

export function openSyncSheet() {
  if (listeners.size === 0) pendingOpen = true;
  listeners.forEach((listener) => listener());
}

/** A host mounting takes a request made before it was there. */
export function takePendingOpen(): boolean {
  const taken = pendingOpen;
  pendingOpen = false;
  return taken;
}

export function useOnOpenSyncSheet(callback: () => void) {
  const latest = React.useRef(callback);
  React.useEffect(() => {
    latest.current = callback;
  });
  React.useEffect(() => {
    const listener = () => latest.current();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
}
