'use client';

import * as React from 'react';

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import { useLocalizer } from '@/lib/i18n/client';
import { ConnectBankSteps } from '@/components/bank-connect/connect-bank-flow';
import { AddAccountChoice, type AddAccountMode } from './add-account-choice';
import { ManualAccountSteps } from './manual-account-steps';

/**
 * "Agregar cuenta": first the choice between connecting the bank (Syncfy,
 * the same flow as Configuración → Bancos, inside this dialog) and adding it
 * by hand; then a manual debit, credit, cash or savings account in four
 * steps. Mounted while open, so every opening starts empty.
 */
export function AddAccountWizard({
  existingNames,
  holderName,
  start = 'choose',
  onClose,
  onCreated,
}: {
  existingNames: ReadonlyArray<string>;
  holderName: string;
  /** Where it opens: the choice, or straight into one of the two ways. */
  start?: 'choose' | AddAccountMode;
  onClose: () => void;
  onCreated: (accountId: string) => void;
}) {
  // Closes with the exit animation before telling the parent.
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const [mode, setMode] = React.useState<'choose' | AddAccountMode>(start);
  // "Cancelar" goes back to the choice when the user came from it.
  const backToChoice = start === 'choose' ? () => setMode('choose') : null;
  const [saving, setSaving] = React.useState(false);

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && !saving && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('common.close')}
        className="sm:max-w-xl"
      >
        {mode === 'choose' ? (
          <>
            <DialogHeader>
              <DialogTitle>{t('accounts.wizard.title')}</DialogTitle>
              <DialogDescription>
                {t('accounts.addChoice.description')}
              </DialogDescription>
            </DialogHeader>
            <AddAccountChoice onChoose={setMode} />
          </>
        ) : mode === 'bank' ? (
          <>
            <DialogHeader className="sr-only">
              <DialogTitle>{t('common.connectBank')}</DialogTitle>
              <DialogDescription>
                {t('accounts.addChoice.bankDescription')}
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <ConnectBankSteps
                onCancel={backToChoice ?? (() => exit.close(onClose))}
                onClose={() => exit.close(onClose)}
              />
            </DialogBody>
          </>
        ) : (
          <ManualAccountSteps
            existingNames={existingNames}
            holderName={holderName}
            saving={saving}
            onSaving={setSaving}
            cancelIsBack={backToChoice !== null}
            onCancel={backToChoice ?? (() => exit.close(onClose))}
            onCreated={exit.after(onCreated)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
