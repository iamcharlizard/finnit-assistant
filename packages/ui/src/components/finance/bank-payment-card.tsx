'use client';

import type * as React from 'react';

import { customCardColors, type CardVariant } from '@finnit/core/ui/bank-card';

import { cn } from '../../lib/utils';
import { CardCircles, CardField } from './bank-payment-card/card-parts';
import {
  CARD_STYLES,
  customCardStyle,
  type CardStyle,
} from './bank-payment-card/card-styles';

interface BankPaymentCardProps {
  /** Preset look; ignored when `primaryColor` is a valid hex color. */
  variant: CardVariant;
  /**
   * Custom card color ('#RRGGBB'). Overrides `variant`. With `secondaryColor`
   * the card uses a 135° gradient; text is white or near-black, whichever
   * keeps WCAG AA contrast against the background (both stops for gradients).
   */
  primaryColor?: string;
  secondaryColor?: string;
  /** Field captions (pass translated text). */
  holderLabel?: string;
  expiryLabel?: string;
  balanceLabel?: string;
  cardTier: string;
  bankName?: string;
  maskedNumber: string;
  holderName?: string;
  expiryDate?: string;
  balance?: string;
  /**
   * An amount in the header, beside the name (e.g. what is available or
   * owed): it shows even when the card is stacked under others.
   */
  headerAmount?: string;
  /** Caption under `headerAmount` ("Disponible", "Debes"). */
  headerAmountLabel?: string;
  onClick?: () => void;
  className?: string;
}

function BankPaymentCard({
  variant,
  primaryColor,
  secondaryColor,
  holderLabel = 'Holder',
  expiryLabel = 'Expires',
  balanceLabel = 'Virtual balance',
  cardTier,
  bankName,
  maskedNumber,
  holderName,
  expiryDate,
  balance,
  headerAmount,
  headerAmountLabel,
  onClick,
  className,
}: BankPaymentCardProps) {
  const custom = customCardColors(primaryColor, secondaryColor);
  const preset = CARD_STYLES[variant];
  const s: CardStyle = custom
    ? customCardStyle(custom.lightText, preset.icon)
    : preset;
  const Icon = s.icon;
  const customStyle: React.CSSProperties | undefined = custom
    ? {
        background: custom.secondary
          ? `linear-gradient(135deg, ${custom.primary} 0%, ${custom.secondary} 100%)`
          : custom.primary,
        color: custom.textColor,
      }
    : undefined;

  return (
    <button
      type="button"
      onClick={onClick}
      data-custom-color={custom ? '' : undefined}
      style={customStyle}
      className={cn(
        'relative flex h-[210px] w-full max-w-[360px] shrink-0 flex-col justify-between overflow-hidden rounded-[28px] border p-[22px] text-left outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-[3px] focus-visible:ring-ring/50',
        s.surface,
        className,
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -top-20 -right-16 size-[220px] rounded-full bg-white/10"
      />

      <span className="relative flex items-start justify-between">
        <span className="flex flex-col gap-0.5">
          <span
            className={cn(
              'text-[10px] font-medium uppercase tracking-[0.25em]',
              s.tier,
            )}
          >
            {cardTier}
          </span>
          {bankName ? (
            <span className={cn('text-[19px] font-bold', s.name)}>
              {bankName}
            </span>
          ) : null}
        </span>
        {headerAmount ? (
          <span className="flex flex-col items-end gap-0.5 text-right">
            {headerAmountLabel ? (
              <span
                className={cn(
                  'text-[10px] font-medium uppercase tracking-[0.2em]',
                  s.tier,
                )}
              >
                {headerAmountLabel}
              </span>
            ) : null}
            <span className={cn('text-[19px] font-bold tabular-nums', s.name)}>
              {headerAmount}
            </span>
          </span>
        ) : (
          <Icon aria-hidden className={cn('size-7', s.iconColor)} />
        )}
      </span>

      <span className="relative flex flex-col gap-2.5">
        <span className={cn('text-[19px] tracking-[0.18em]', s.number)}>
          {maskedNumber}
        </span>

        <span className="flex items-end justify-between">
          {balance ? (
            <CardField label={balanceLabel} value={balance} s={s} />
          ) : (
            <span className="flex gap-5">
              {holderName ? (
                <CardField label={holderLabel} value={holderName} s={s} />
              ) : null}
              {expiryDate ? (
                <CardField label={expiryLabel} value={expiryDate} s={s} />
              ) : null}
            </span>
          )}

          <CardCircles circles={s.circles} />
        </span>
      </span>
    </button>
  );
}

export { BankPaymentCard, type BankPaymentCardProps, type CardVariant };
