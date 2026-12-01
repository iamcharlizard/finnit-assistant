import * as React from 'react';
import { useTranslations } from 'use-intl';
import { CircleCheck, Link2, ReceiptText, type LucideIcon } from 'lucide-react-native';

import type { PaymentItem } from '@finnit/core/recurring/view';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Sheet } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';

function Choice({
  icon,
  title,
  hint,
  onPress,
  primary = false,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <TwPressable
      accessibilityRole="button"
      accessibilityHint={hint}
      onPress={onPress}
      className={
        primary
          ? 'flex-row items-center gap-3 rounded-2xl border border-brand bg-brand-5 p-4 active:bg-brand-10'
          : 'flex-row items-center gap-3 rounded-2xl border border-outline p-4 active:bg-track'
      }
    >
      <TwView className={primary ? 'size-10 items-center justify-center rounded-xl bg-brand-15' : 'size-10 items-center justify-center rounded-xl bg-track'}>
        <Icon icon={icon} size={20} color={primary ? '--brand-ink' : '--on-surface-variant'} />
      </TwView>
      <TwView className="min-w-0 flex-1 gap-0.5">
        <Text weight="medium" className="text-sm">
          {title}
        </Text>
        <Text className="text-xs text-on-surface-variant">{hint}</Text>
      </TwView>
    </TwPressable>
  );
}

/**
 * "Marcar pagado": how the payment was paid. Recording the expense (the
 * expense form, linked to the payment) comes first; linking one already
 * recorded; or only marking it, after a warning that no expense is then
 * recorded. A loan's payment always needs its expense (no "only mark").
 */
export function PayChoiceSheet({
  item,
  busy,
  onRegister,
  onLink,
  onMarkOnly,
  onClose,
}: {
  item: PaymentItem;
  busy: boolean;
  onRegister: () => void;
  onLink: () => void;
  onMarkOnly: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('recurring.pay');
  const tc = useTranslations('common');
  const [confirming, setConfirming] = React.useState(false);
  const canMarkOnly = !item.debtId;

  if (confirming) {
    return (
      <Sheet
        open
        onOpenChange={(next) => !next && !busy && onClose()}
        title={t('confirmTitle')}
        closeLabel={tc('close')}
        footer={
          <TwView className="gap-2">
            <Button label={t('confirmRegister')} onPress={onRegister} disabled={busy} className="w-full" />
            <Button variant="outline" label={t('confirmMark')} onPress={onMarkOnly} disabled={busy} className="w-full" />
          </TwView>
        }
      >
        <TwView className="gap-3">
          <Text className="text-sm">{t('confirmBody')}</Text>
          <Text className="text-xs text-on-surface-variant">{t('confirmTip')}</Text>
          <Button variant="ghost" size="sm" label={t('back')} onPress={() => setConfirming(false)} className="self-start" />
        </TwView>
      </Sheet>
    );
  }

  return (
    <Sheet
      open
      onOpenChange={(next) => !next && !busy && onClose()}
      title={t('title', { name: item.name })}
      description={t('description', { date: item.dateLabel, amount: item.amountLabel })}
      closeLabel={tc('close')}
    >
      <TwView className="gap-2">
        <Choice primary icon={ReceiptText} title={t('register')} hint={t('registerHint')} onPress={onRegister} />
        <Choice icon={Link2} title={t('link')} hint={t('linkHint')} onPress={onLink} />
        {canMarkOnly ? (
          <Choice icon={CircleCheck} title={t('markOnly')} hint={t('markOnlyHint')} onPress={() => setConfirming(true)} />
        ) : null}
      </TwView>
    </Sheet>
  );
}
