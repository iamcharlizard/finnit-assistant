import * as React from 'react';

import { setToastPosition, type ToastPosition } from '@finnit/ui-native/components/ui/toaster';

import { readItem, writeItem } from '@/lib/session/storage';

function stored(): ToastPosition {
  return readItem('toastPosition') === 'bottom' ? 'bottom' : 'top';
}

/** Applies this device's choice to the Toaster; call it once on launch. */
export function applyStoredToastPosition() {
  setToastPosition(stored());
}

/**
 * "Posición de los avisos" (Configuración → Apariencia): top (the default)
 * or bottom, saved on this device and applied at once.
 */
export function useToastPosition(): [ToastPosition, (next: ToastPosition) => void] {
  const [position, setPosition] = React.useState<ToastPosition>(stored);
  const change = React.useCallback((next: ToastPosition) => {
    setPosition(next);
    setToastPosition(next);
    void writeItem('toastPosition', next === 'bottom' ? 'bottom' : null);
  }, []);
  return [position, change];
}
