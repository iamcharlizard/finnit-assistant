import { useTranslations } from 'use-intl';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react-native';

import type { AllocationPreview, PaymentSurplus, PendingPayment } from '@finnit/core/debts/allocation';
import { maskIf } from '@finnit/core/finance/mask';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Checkbox } from '@finnit/ui-native/components/ui/checkbox';
import { Text } from '@finnit/ui-native/components/ui/text';
import { ToggleGroup } from '@finnit/ui-native/components/ui/toggle-group';

import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';

import { PaymentNote } from './payment-note';

/**
 * The pending payments a loan payment covers (none = a payment to the
 * balance), and what falls short or is left over with the amount typed.
 */
export function AllocationPicker({
  pending,
  chosen,
  onToggle,
  preview,
  surplus,
  onSurplusChange,
  money,
}: {
  pending: PendingPayment[];
  chosen: string[];
  onToggle: (occurrenceId: string, on: boolean) => void;
  preview: AllocationPreview | null;
  surplus: PaymentSurplus;
  onSurplusChange: (surplus: PaymentSurplus) => void;
  money: (n: number) => string;
}) {
  const ta = useTranslations('debts.payment.allocation');
  // What each payment owes is masked with "Ocultar montos"; the notes follow the amount typed.
  const { hidden } = useAmountsVisibility();

  return (
    <TwView className="gap-2">
      <Text weight="medium" className="text-sm">
        {ta('title')}
      </Text>
      <Text className="text-xs text-on-surface-variant">{ta('hint')}</Text>
      <TwView className="rounded-input border border-input">
        {pending.map((p, index) => (
          <TwView key={p.occurrenceId} className={cn('flex-row items-center gap-3 px-3 py-2', index > 0 && 'border-t border-glass-border')}>
            <Checkbox
              checked={chosen.includes(p.occurrenceId)}
              onCheckedChange={(on) => onToggle(p.occurrenceId, on)}
              label={p.dateLabel}
              hideLabel
            />
            <TwView className="min-w-0 flex-1">
              <Text className="text-sm">{p.dateLabel}</Text>
              {p.concepts.length > 0 ? (
                <Text numberOfLines={1} className="text-xs text-on-surface-variant">
                  {p.concepts.join(' · ')}
                </Text>
              ) : null}
            </TwView>
            <Text className="text-sm" style={{ fontVariant: ['tabular-nums'] }}>
              {ta('due', { amount: maskIf(hidden, money(p.due)) })}
            </Text>
          </TwView>
        ))}
      </TwView>
      {chosen.length === 0 ? (
        <PaymentNote icon={Info}>{ta('abonoNote')}</PaymentNote>
      ) : preview && preview.shortfall > 0 ? (
        <PaymentNote icon={AlertTriangle} warning>
          {ta('shortfall', { amount: money(preview.shortfall), date: preview.partial?.dateLabel ?? '' })}
        </PaymentNote>
      ) : preview && preview.surplus > 0 ? (
        <TwView className="gap-2">
          <PaymentNote icon={AlertTriangle} warning>
            {ta('surplus', { amount: money(preview.surplus) })}
          </PaymentNote>
          <ToggleGroup
            options={[
              { value: 'next', label: ta('surplusNext') },
              { value: 'balance', label: ta('surplusBalance') },
            ]}
            value={surplus}
            onValueChange={onSurplusChange}
            accessibilityLabel={ta('surplus', { amount: money(preview.surplus) })}
          />
        </TwView>
      ) : preview ? (
        <PaymentNote icon={CheckCircle2}>{ta('exact')}</PaymentNote>
      ) : null}
    </TwView>
  );
}
