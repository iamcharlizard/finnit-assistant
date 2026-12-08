import { TriangleAlert } from 'lucide-react-native';
import { useTranslations } from 'use-intl';

import { Button } from '@finnit/ui-native/components/ui/button';

import { StepResult } from './step-result';

/** The flow failed: try again (or pick another bank) or leave. */
export function ErrorStep({
  message,
  canRetry,
  onRetry,
  onClose,
}: {
  message: string;
  canRetry: boolean;
  onRetry: () => void;
  onClose: () => void;
}) {
  const t = useTranslations();
  return (
    <StepResult icon={TriangleAlert} tone="expense" title={t('bankConnect.error.title')} body={message} alert>
      <Button
        variant="secondary"
        label={canRetry ? t('bankConnect.error.retry') : t('bankConnect.widget.back')}
        onPress={onRetry}
      />
      <Button variant="outline" label={t('common.close')} onPress={onClose} />
    </StepResult>
  );
}
