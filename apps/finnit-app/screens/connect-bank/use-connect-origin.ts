import * as React from 'react';
import { useLocalSearchParams, useNavigation } from 'expo-router';

/** Where "Conectar banco" was opened from: decides the done button. */
export type ConnectOrigin = 'accounts' | 'banks' | 'other';

interface NavState {
  index?: number;
  routes: { name: string; state?: NavState }[];
}

/** The focused leaf route's name under a route (a tab inside `(tabs)`). */
function leafName(route: { name: string; state?: NavState } | undefined): string {
  if (!route) return '';
  const nested = route.state;
  if (nested?.routes.length) return leafName(nested.routes[nested.index ?? nested.routes.length - 1]);
  return route.name;
}

/**
 * `?from=accounts|banks` when the link says so; otherwise the screen
 * under this one in the stack (the Cuentas tab, a settings screen…).
 * Read once, when the screen opens.
 */
export function useConnectOrigin(): ConnectOrigin {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const navigation = useNavigation();
  const [origin] = React.useState<ConnectOrigin>(() => {
    if (from === 'accounts' || from === 'banks') return from;
    const state = navigation.getState() as NavState | undefined;
    if (!state) return 'other';
    const index = state.index ?? state.routes.length - 1;
    const previous = leafName(state.routes[index - 1]);
    if (previous.startsWith('accounts')) return 'accounts';
    if (previous.startsWith('settings')) return 'banks';
    return 'other';
  });
  return origin;
}
