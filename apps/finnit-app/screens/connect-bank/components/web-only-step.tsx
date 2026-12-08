import { Globe } from 'lucide-react-native';
import { useTranslations } from 'use-intl';

import { Button } from '@finnit/ui-native/components/ui/button';

import { StepResult } from './step-result';

/**
 * Banks (or security checks) that need Syncfy's widget: the app has no
 * widget yet, so they're connected from the web for now.
 */
export function WebOnlyStep({
  siteName,
  startedLogin,
  onPickAnother,
  onClose,
}: {
  siteName: string;
  /** The login started here but the bank asked for a check the app can't show. */
  startedLogin: boolean;
  onPickAnother: () => void;
  onClose: () => void;
}) {
  const t = useTranslations();
  return (
    <StepResult
      icon={Globe}
      tone="muted"
      title={t('bankConnect.app.webOnlyTitle')}
      body={
        startedLogin
          ? t('bankConnect.app.webOnlyStarted', { bank: siteName })
          : t('bankConnect.app.webOnly', { bank: siteName })
      }
    >
      <Button variant="secondary" label={t('bankConnect.widget.back')} onPress={onPickAnother} />
      <Button variant="outline" label={t('common.close')} onPress={onClose} />
    </StepResult>
  );
}
