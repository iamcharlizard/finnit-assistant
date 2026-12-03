'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';

import { accountsHref } from '@finnit/core/accounts/href';
import type { DayKey } from '@finnit/core/finance/dates';

/**
 * Moving around "Cuentas y tarjetas": another account, all of them, the
 * archived ones or another day, through the URL. The chosen card moves at
 * once (`activeId`) while its details arrive with the navigation (`pending`).
 */
export function useAccountsNavigation({
  selectedId,
  showArchived,
  day,
  focused,
}: {
  selectedId: string | null;
  showArchived: boolean;
  /** The day shown (none = today); it stays when another account is chosen. */
  day: DayKey | null;
  focused: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  // `id: null` = none, all accounts together.
  const [requested, setRequested] = React.useState<{
    id: string | null;
  } | null>(null);
  const activeId = pending && requested ? requested.id : selectedId;

  const navigate = (
    account: string | null | undefined,
    archived = showArchived,
    onDay: DayKey | null = day,
  ) => {
    // Another day of the same view keeps its tab (Analíticos, Resumen…).
    const sameView = (account ?? null) === selectedId;
    const tab = sameView
      ? new URLSearchParams(window.location.search).get('tab')
      : null;
    startTransition(() =>
      router.push(
        accountsHref({ account, archived, day: onDay, focused, tab }),
        { scroll: false },
      ),
    );
  };

  const showDay = (next: DayKey | null) =>
    navigate(selectedId, showArchived, next);

  /** Choosing the active card again lets it go: all accounts together. */
  function selectAccount(id: string | null) {
    const next = id === activeId ? null : id;
    if (next === activeId) return;
    setRequested({ id: next });
    navigate(next);
  }

  return { pending, activeId, navigate, showDay, selectAccount };
}
