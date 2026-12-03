'use client';

import { useTranslations } from 'next-intl';

import { todayKey } from '@finnit/core/finance/dates';
import { validateTransfer } from '@finnit/core/new-entry/form';
import { transferSources } from '@finnit/core/new-entry/options';
import { TransferForm } from '../../transfer-form';
import type { NewEntryPrefill } from '../types';
import type { FlowState } from '../use-flow-state';

/** A transfer between the user's accounts, or a card payment (`cards`). */
export function TransferStep({
  s,
  cards,
  prefill,
  onSubmit,
}: {
  s: FlowState;
  cards: boolean | undefined;
  prefill: NewEntryPrefill | undefined;
  onSubmit: () => void;
}) {
  const t = useTranslations();
  const { accounts, transfer, busy } = s;
  if (transferSources(accounts).length === 0 || accounts.length < 2) {
    return (
      <p className="py-4 text-sm text-on-surface-variant">
        {t('newEntry.noTransferAccounts')}
      </p>
    );
  }
  return (
    <TransferForm
      legs={s.legs}
      onLegs={s.setLegs}
      legPicks={s.legPicks}
      onLegPick={(side, id) =>
        s.setLegPicks((current) => ({ ...current, [side]: id }))
      }
      cardDueDate={prefill?.cardDueDate}
      onlyCards={cards}
      draft={transfer}
      onChange={s.setTransfer}
      accounts={accounts}
      errors={
        s.transferTried ? validateTransfer(transfer, accounts, todayKey()) : {}
      }
      busy={busy !== null}
      busyLabel={
        busy === 'checking' ? t('newEntry.checking') : t('newEntry.saving')
      }
      submitError={s.submitError}
      onSubmit={onSubmit}
    />
  );
}
