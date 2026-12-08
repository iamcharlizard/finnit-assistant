import { PartyPopper } from 'lucide-react-native';
import { useTranslations } from 'use-intl';
import type { ConnectedBank } from '@finnit/bank-connect';

import { Button } from '@finnit/ui-native/components/ui/button';

import type { ConnectOrigin } from '../use-connect-origin';
import { StepResult } from './step-result';

/** Connected: back where the flow was opened from (Cuentas, Bancos…), or to the movements. */
export function DoneStep({
  bank,
  linked,
  origin,
  onFinish,
  onSeeMovements,
}: {
  bank: ConnectedBank;
  linked: number;
  origin: ConnectOrigin;
  onFinish: () => void;
  onSeeMovements: () => void;
}) {
  const t = useTranslations('bankConnect');
  return (
    <StepResult
      icon={PartyPopper}
      tone="income"
      title={t('done.title', { bank: bank.institution ?? t('done.yourBank') })}
      body={linked ? t('done.linked', { count: linked }) : t('done.noneLinked')}
    >
      <Button
        variant="secondary"
        label={origin === 'accounts' ? t('app.viewAccounts') : t('done.seeAccounts')}
        onPress={onFinish}
      />
      {linked ? <Button variant="outline" label={t('done.seeMovements')} onPress={onSeeMovements} /> : null}
    </StepResult>
  );
}
