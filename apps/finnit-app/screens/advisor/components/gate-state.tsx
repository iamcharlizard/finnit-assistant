import { useTranslations } from 'use-intl';
import { CloudOff, PauseCircle, Sparkles } from 'lucide-react-native';

import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';

/** Why the advisor can't be used now: no connection, not on for this account, or paused. */
export type GateReason = 'offline' | 'disabled' | 'ai_unavailable';

export function GateState({ reason, onRetry }: { reason: GateReason; onRetry?: () => void }) {
  const t = useTranslations('advisor.gate');
  const tc = useTranslations('common');
  const action = onRetry ? { label: tc('retry'), onPress: onRetry } : undefined;
  if (reason === 'offline') {
    return <EmptyState icon={CloudOff} title={t('offlineTitle')} description={t('offlineBody')} action={action} />;
  }
  if (reason === 'ai_unavailable') {
    return (
      <EmptyState icon={PauseCircle} title={t('aiUnavailableTitle')} description={t('aiUnavailableBody')} action={action} />
    );
  }
  return <EmptyState icon={Sparkles} title={t('disabledTitle')} description={t('disabledBody')} />;
}
