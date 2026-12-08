import { Landmark, LockKeyhole, ShieldCheck, Unplug } from 'lucide-react-native';
import { useTranslations } from 'use-intl';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { BodyMd } from '@finnit/ui-native/components/ui/typography';

import { StepHeading } from './step-heading';

const POINTS = [
  { icon: LockKeyhole, key: 'credentials' },
  { icon: Landmark, key: 'data' },
  { icon: Unplug, key: 'disconnect' },
] as const;

/** What happens with the user's data, before anything is asked. */
export function ConsentStep({ onAccept, onCancel }: { onAccept: () => void; onCancel: () => void }) {
  const t = useTranslations();
  return (
    <TwView className="gap-6">
      <StepHeading icon={ShieldCheck} title={t('bankConnect.consent.title')} />
      <TwView className="gap-4">
        {POINTS.map(({ icon, key }) => (
          <TwView key={key} className="flex-row gap-3">
            <Icon icon={icon} size={20} color="--brand-ink" />
            <BodyMd className="flex-1 text-on-surface-variant">{t(`bankConnect.consent.${key}`)}</BodyMd>
          </TwView>
        ))}
      </TwView>
      <BodyMd className="text-sm text-on-surface-variant">{t('bankConnect.consent.agreement')}</BodyMd>
      <TwView className="gap-3">
        <Button variant="secondary" label={t('bankConnect.consent.accept')} onPress={onAccept} />
        <Button variant="outline" label={t('common.cancel')} onPress={onCancel} />
      </TwView>
    </TwView>
  );
}
