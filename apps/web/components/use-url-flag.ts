'use client';

import * as React from 'react';

/**
 * An on/off filter kept in the URL as `?<name>=1` without navigating (a
 * reload keeps it): starts from the URL and writes it back on change. Off
 * leaves the parameter out.
 */
export function useUrlFlag(name: string): [boolean, (on: boolean) => void] {
  const [on, setOn] = React.useState(false);
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setOn(params.get(name) === '1');
  }, [name]);
  const change = React.useCallback(
    (next: boolean) => {
      setOn(next);
      const params = new URLSearchParams(window.location.search);
      if (next) params.set(name, '1');
      else params.delete(name);
      const query = params.toString();
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${query ? `?${query}` : ''}`,
      );
    },
    [name],
  );
  return [on, change];
}
