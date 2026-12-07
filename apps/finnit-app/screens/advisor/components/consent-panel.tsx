import * as React from 'react';
import { useTranslations } from 'use-intl';
import { Check, ShieldCheck, X } from 'lucide-react-native';

import { acceptAdvisorConsent } from '@finnit/core/advisor/api';
import { consentView } from '@finnit/core/advisor/consent';
import type { AdvisorStatus } from '@finnit/core/advisor/request';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

function Points({ title, items, icon, color }: { title: string; items: string[]; icon: typeof Check; color: `--${string}` }) {
  return (
    <TwView className="gap-2">
      <Text weight="bold" className="text-sm">
        {title}
      </Text>
      {items.map((item) => (
        <TwView key={item} className="flex-row items-start gap-2">
          <Icon icon={icon} size={16} color={color} />
          <Text className="flex-1 text-sm">{item}</Text>
        </TwView>
      ))}
    </TwView>
  );
}

/**
 * Before the first message: what is sent to the AI and what never is,
 * that Finnit computes the figures, and the disclaimer. "Aceptar" stores
 * the consent (`acceptAdvisorConsent`); "Ahora no" goes back.
 */
export function ConsentPanel({ onAccepted, onDecline }: { onAccepted: (status: AdvisorStatus) => void; onDecline: () => void }) {
  const t = useTranslations('advisor');
  const run = useGql();
  const view = consentView(useLocalizer());
  const [saving, setSaving] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  const accept = async () => {
    setSaving(true);
    setFailed(false);
    try {
      onAccepted(await acceptAdvisorConsent(run));
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <TwView className="gap-5 rounded-card border border-outline bg-surface p-5">
      <TwView className="gap-2">
        <TwView className="size-11 items-center justify-center rounded-full bg-brand-10">
          <Icon icon={ShieldCheck} size={22} color="--brand-ink" />
        </TwView>
        <Text accessibilityRole="header" weight="bold" className="text-lg">
          {view.title}
        </Text>
        <Text className="text-sm text-on-surface-variant">{view.intro}</Text>
      </TwView>
      <Points title={view.sendsTitle} items={view.sends} icon={Check} color="--on-surface-variant" />
      <Points title={view.neverTitle} items={view.neverSends} icon={X} color="--income" />
      <TwView className="gap-1.5">
        {view.points.map((point) => (
          <Text key={point} className="text-xs text-on-surface-variant">
            {point}
          </Text>
        ))}
      </TwView>
      <Text weight="medium" className="text-xs">
        {view.disclaimer}
      </Text>
      {failed ? <Text className="text-xs text-expense">{t('errors.internal')}</Text> : null}
      <TwView className="gap-2">
        <Button label={view.accept} disabled={saving} onPress={() => void accept()} />
        <Button variant="ghost" label={view.decline} onPress={onDecline} />
      </TwView>
    </TwView>
  );
}
