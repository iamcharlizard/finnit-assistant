import * as React from 'react';

type EndListener = () => void;
type Subscribe = (listener: EndListener) => () => void;

const ScrollEndContext = React.createContext<Subscribe | null>(null);

/** Gives a Screen's content `useOnScrollEnd`. */
export const ScrollEndProvider = ScrollEndContext.Provider;

/**
 * Infinite scroll inside a Screen: `onEnd` runs when the content's end comes
 * near (the lists load their next page). A list outside a Screen never
 * hears it.
 */
export function useOnScrollEnd(onEnd: () => void) {
  const subscribe = React.useContext(ScrollEndContext);
  const latest = React.useRef(onEnd);
  React.useEffect(() => {
    latest.current = onEnd;
  }, [onEnd]);
  React.useEffect(() => subscribe?.(() => latest.current()), [subscribe]);
}

/** A Screen's side: who listens for the end, and telling them it came near. */
export function useScrollEndListeners(): {
  subscribe: Subscribe;
  notifyEnd: () => void;
} {
  const listeners = React.useRef(new Set<EndListener>());
  const subscribe = React.useCallback((listener: EndListener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);
  const notifyEnd = React.useCallback(() => {
    listeners.current.forEach((listener) => listener());
  }, []);
  return { subscribe, notifyEnd };
}
