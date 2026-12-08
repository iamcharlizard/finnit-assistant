import * as React from 'react';

import { maskMoneyText } from '@finnit/core/finance/mask';

import { useAmountsVisibility } from './amounts-visibility';

/**
 * A view as the screen shows it: masked by core's `mask` while "Ocultar
 * montos" is on, the view itself otherwise (null stays null).
 */
export function useMaskedView<T>(
  view: T | null | undefined,
  mask: (view: T) => T,
): T | null {
  const { hidden } = useAmountsVisibility();
  return React.useMemo(
    () => (view == null ? null : hidden ? mask(view) : view),
    [view, hidden, mask],
  );
}

/**
 * For the few figures a component formats itself (a day's total, a
 * sheet's description quoting an amount): every amount in the text masked
 * while "Ocultar montos" is on.
 */
export function useMaskMoney(): (text: string) => string {
  const { hidden } = useAmountsVisibility();
  return React.useCallback(
    (text: string) => (hidden ? maskMoneyText(text) : text),
    [hidden],
  );
}
