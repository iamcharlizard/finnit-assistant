import * as React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { customCardColors, type CardVariant } from '@finnit/core/ui/bank-card';

import { TwPressable, TwView } from '../../lib/tw';
import { useAppTheme } from '../../theme/theme-root';
import { Text } from '../ui/text';
import { LOOKS, customLook } from './bank-payment-card/card-looks';

interface BankPaymentCardProps {
  variant: CardVariant;
  /** Custom color ('#RRGGBB'); with `secondaryColor`, a 135° gradient. */
  primaryColor?: string;
  secondaryColor?: string;
  holderLabel?: string;
  expiryLabel?: string;
  balanceLabel?: string;
  cardTier: string;
  bankName?: string;
  maskedNumber: string;
  holderName?: string;
  expiryDate?: string;
  balance?: string;
  /** An amount in the header (what is available or owed): it shows even when the card is stacked. */
  headerAmount?: string;
  /** Caption above `headerAmount` ("Disponible", "Debes"). */
  headerAmountLabel?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** Extra shadow (e.g. the active card in a stack). */
  shadow?: string;
  dimmed?: boolean;
}

export const BANK_CARD_HEIGHT = 210;

/** An account drawn as a card (@finnit/ui's BankPaymentCard). */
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
  onPress,
  accessibilityLabel,
  shadow,
  dimmed,
}: BankPaymentCardProps) {
  const { scheme, tokens } = useAppTheme();
  const id = React.useId().replace(/:/g, '');
  const [width, setWidth] = React.useState(0);
  const dark = scheme === 'dark' ? 1 : 0;
  const pick = (pair: [string, string]) => {
    const value = pair[dark]!;
    return value.startsWith('--')
      ? (tokens[value as `--${string}`] ?? value)
      : value;
  };

  const colors = customCardColors(primaryColor, secondaryColor);
  const custom = colors?.textColor;
  const look = LOOKS[variant];
  const ownLook = colors ? customLook(colors.lightText) : undefined;

  const stops: [string, string] = colors
    ? [colors.primary, colors.secondary ?? colors.primary]
    : [pick(look.surface[0]!), pick(look.surface[1]!)];
  const text = (pair: [string, string]) => custom ?? pick(pair);
  const circles: [string, string] = ownLook ? ownLook.circles : look.circles;
  const border = ownLook ? ownLook.border : pick(look.border);
  const Glyph = look.icon;

  const field = (label: string, value: string) => (
    <TwView>
      <Text
        className="text-[9px] uppercase tracking-wider"
        style={{ color: text(look.label) }}
      >
        {label}
      </Text>
      <Text
        weight="medium"
        className="text-[13px]"
        style={{ color: text(look.value) }}
      >
        {value}
      </Text>
    </TwView>
  );

  return (
    <TwPressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={
        accessibilityLabel ??
        [
          bankName,
          cardTier,
          maskedNumber,
          balance,
          headerAmountLabel,
          headerAmount,
        ]
          .filter(Boolean)
          .join(', ')
      }
      onPress={onPress}
      disabled={!onPress}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      className="w-full justify-between overflow-hidden rounded-[28px] border p-[22px] active:opacity-90"
      style={{
        height: BANK_CARD_HEIGHT,
        borderColor: border,
        boxShadow: shadow ?? ownLook?.shadow ?? look.shadow,
        opacity: dimmed ? 0.7 : 1,
      }}
    >
      {width > 0 ? (
        <Svg
          style={StyleSheet.absoluteFill}
          width={width}
          height={BANK_CARD_HEIGHT}
          pointerEvents="none"
        >
          <Defs>
            <LinearGradient id={`card-${id}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={stops[0]} />
              <Stop offset="1" stopColor={stops[1]} />
            </LinearGradient>
          </Defs>
          <Rect
            x={0}
            y={0}
            width={width}
            height={BANK_CARD_HEIGHT}
            fill={`url(#card-${id})`}
          />
        </Svg>
      ) : null}
      <View pointerEvents="none" style={[styles.glow]} />
      <TwView className="flex-row items-start justify-between">
        <TwView className="gap-0.5">
          <Text
            weight="medium"
            className="text-[10px] uppercase tracking-[0.25em]"
            style={{ color: text(look.tier) }}
          >
            {cardTier}
          </Text>
          {bankName ? (
            <Text
              weight="bold"
              numberOfLines={1}
              className="text-[19px]"
              style={{ color: text(look.name) }}
            >
              {bankName}
            </Text>
          ) : null}
        </TwView>
        {headerAmount ? (
          <TwView className="items-end gap-0.5">
            {headerAmountLabel ? (
              <Text
                weight="medium"
                className="text-[10px] uppercase tracking-[0.2em]"
                style={{ color: text(look.tier) }}
              >
                {headerAmountLabel}
              </Text>
            ) : null}
            <Text
              weight="bold"
              className="text-[19px]"
              style={{ color: text(look.name), fontVariant: ['tabular-nums'] }}
            >
              {headerAmount}
            </Text>
          </TwView>
        ) : (
          <Glyph
            size={28}
            color={custom ?? pick(look.iconColor)}
            opacity={custom ? 0.7 : 1}
          />
        )}
      </TwView>
      <TwView className="gap-2.5">
        <Text
          className="text-[19px] tracking-[0.18em]"
          style={{ color: text(look.number) }}
        >
          {maskedNumber}
        </Text>
        <TwView className="flex-row items-end justify-between">
          {balance ? (
            field(balanceLabel, balance)
          ) : (
            <TwView className="flex-row gap-5">
              {holderName ? field(holderLabel, holderName) : null}
              {expiryDate ? field(expiryLabel, expiryDate) : null}
            </TwView>
          )}
          <TwView className="flex-row items-center">
            <TwView
              className="z-[1] size-[22px] rounded-full"
              style={{ backgroundColor: circles[0] }}
            />
            <TwView
              className="-ml-2 size-[22px] rounded-full"
              style={{ backgroundColor: circles[1] }}
            />
          </TwView>
        </TwView>
      </TwView>
    </TwPressable>
  );
}

const styles = StyleSheet.create({
  glow: {
    position: 'absolute',
    top: -80,
    right: -64,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
});

export { BankPaymentCard, type BankPaymentCardProps };
