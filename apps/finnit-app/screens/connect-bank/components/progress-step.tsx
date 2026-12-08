import { useTranslations } from 'use-intl';

import { TwView } from '@finnit/ui-native/lib/tw';
import { LogoSpinner } from '@finnit/ui-native/components/ui/logo-spinner';
import { BodyMd, TitleLg } from '@finnit/ui-native/components/ui/typography';

/** Waiting (loading banks, logging in to the bank, saving…). */
export function ProgressStep({ title, message, hint }: { title?: string; message: string; hint?: string }) {
  const t = useTranslations('common');
  return (
    <TwView accessibilityRole="progressbar" accessibilityLiveRegion="polite" className="items-center gap-4 py-10">
      <LogoSpinner size={40} accessibilityLabel={t('loading')} />
      {title ? <TitleLg className="text-center">{title}</TitleLg> : null}
      <BodyMd className="text-center">{message}</BodyMd>
      {hint ? <BodyMd className="text-center text-sm text-on-surface-variant">{hint}</BodyMd> : null}
    </TwView>
  );
}
