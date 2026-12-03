'use client';

import { useTranslations } from 'next-intl';

import { isCardPayment } from '@finnit/core/new-entry/options';
import type { FlowState } from './use-flow-state';
import type { ReceiptCaptureActions } from './use-receipt-capture';

/** The sheet's title for the current step. */
export function useStepTitle(
  s: FlowState,
  reader: ReceiptCaptureActions['reader'],
): string {
  const t = useTranslations();
  const step = s.step;
  switch (step.name) {
    case 'kind':
      return t('newEntry.title');
    case 'entry':
      return t(`newEntry.titles.${s.entry.type}`);
    case 'transfer':
      return step.cards || isCardPayment(s.accounts, s.transfer.toAccountId)
        ? t('newEntry.titles.cardPayment')
        : t('newEntry.titles.transfer');
    case 'duplicates':
    case 'receiptMatch':
      return t('newEntry.titles.duplicates');
    case 'matchAsk':
      return t('newEntry.matchAsk.title', { name: step.option.name });
    case 'receipt':
      if (reader.state.phase === 'reading') {
        return t('receipts.titles.reading');
      }
      return reader.state.phase === 'failed' &&
        reader.state.receiptId &&
        reader.state.reason !== 'alreadyConfirmed'
        ? t('receipts.titles.failed')
        : t('receipts.titles.capture');
    case 'upload':
      return t('newEntry.titles.upload');
    case 'screenshot':
      return t(`screenshots.titles.${s.shotPhase}`);
  }
}
