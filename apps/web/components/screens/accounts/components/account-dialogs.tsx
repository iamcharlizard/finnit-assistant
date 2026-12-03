'use client';

import { useRouter } from 'next/navigation';

import { BalanceUpdateDialog } from '@/components/accounts/balance-update-dialog';
import { EditAccountDialog } from '@/components/accounts/edit-account-dialog';
import { accountsHref } from '@finnit/core/accounts/href';
import type { AccountSummary } from '@finnit/core/accounts/view';

/** The selected account's "Actualizar saldo" and "Editar" dialogs. */
export function AccountDialogs({
  account,
  holderName,
  showArchived,
  open,
  onClose,
}: {
  account: AccountSummary;
  holderName: string;
  showArchived: boolean;
  open: 'balance' | 'edit' | null;
  onClose: () => void;
}) {
  const router = useRouter();
  if (open === 'balance') {
    return (
      <BalanceUpdateDialog
        account={account}
        onClose={onClose}
        onSaved={() => {
          onClose();
          router.refresh();
        }}
      />
    );
  }
  if (open === 'edit') {
    return (
      <EditAccountDialog
        account={account}
        holderName={holderName}
        onClose={onClose}
        onSaved={(change) => {
          onClose();
          if (change?.archived && !showArchived) {
            // The archived account leaves the list: show the first one.
            router.push(accountsHref({ archived: false }), { scroll: false });
          }
          router.refresh();
        }}
      />
    );
  }
  return null;
}
