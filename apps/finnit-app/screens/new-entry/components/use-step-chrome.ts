import { useTranslations } from 'use-intl';

import type { EntryKind } from '@finnit/core/new-entry/form';

import type { Busy, Step } from './new-entry-steps';
import type { useNewEntrySubmit } from './use-new-entry-submit';

/** The sheet's title on each step. */
export function useStepTitle(step: Step, entryType: Exclude<EntryKind, 'transfer'>, cardPayment: boolean): string {
  const t = useTranslations();
  switch (step.name) {
    case 'entry':
      return t(`newEntry.titles.${entryType}`);
    case 'transfer':
      return t(step.cards || cardPayment ? 'newEntry.titles.cardPayment' : 'newEntry.titles.transfer');
    case 'duplicates':
      return t('newEntry.titles.duplicates');
    case 'matchAsk':
      return t('newEntry.matchAsk.title', { name: step.option.name });
    case 'receipt':
      return t('receipts.titles.capture');
    default:
      return t('newEntry.title');
  }
}

/** The step's main button (the sheet's footer), if it has one. */
export function useFooterAction(
  step: Step,
  entryType: Exclude<EntryKind, 'transfer'>,
  cardPayment: boolean,
  busy: Busy,
  submit: ReturnType<typeof useNewEntrySubmit>,
): { label: string; onPress: () => void } | null {
  const t = useTranslations();
  const busyLabel = busy === 'checking' ? t('newEntry.checking') : t('newEntry.saving');
  switch (step.name) {
    case 'entry':
      return { label: busy ? busyLabel : t(`newEntry.submit.${entryType}`), onPress: () => void submit.submitEntry() };
    case 'transfer':
      return {
        label: busy ? busyLabel : t(cardPayment ? 'newEntry.submit.cardPayment' : 'newEntry.submit.transfer'),
        onPress: () => void submit.submitTransfer(),
      };
    case 'duplicates':
      return {
        label: busy ? t('newEntry.saving') : t('newEntry.duplicates.createAnyway'),
        onPress: () => submit.answerDuplicate({ kind: 'createAnyway' }),
      };
    case 'matchAsk':
      return { label: busy ? t('newEntry.saving') : t('newEntry.matchAsk.yes'), onPress: () => void submit.answerMatch(true) };
    default:
      return null;
  }
}
