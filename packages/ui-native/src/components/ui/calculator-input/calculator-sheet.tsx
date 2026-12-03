import * as React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  amountText,
  hasOperation,
  type CalcKey,
} from '@finnit/core/finance/calculator';
import {
  formatMoneyText,
  type MoneyFormat,
} from '@finnit/core/format/money-format';

import { cn } from '../../../lib/utils';
import { TwView } from '../../../lib/tw';
import { Text } from '../text';
import { expressionText, type CalculatorLabels } from './calculator-text';
import { Keypad } from './keypad';

/** The keypad's bottom sheet: the operation, its result and the keys. */
export function CalculatorSheet({
  open,
  expression,
  result,
  invalid,
  format,
  labels,
  onKey,
  onDone,
  onClose,
  onDismiss,
}: {
  open: boolean;
  expression: string;
  result: number | null;
  invalid: boolean;
  format: MoneyFormat;
  labels: CalculatorLabels;
  onKey: (key: CalcKey) => void;
  /** "Done" was pressed. */
  onDone: () => void;
  /** A tap outside or the back button. */
  onClose: () => void;
  /** The sheet finished hiding. */
  onDismiss: () => void;
}) {
  const insets = useSafeAreaInsets();
  const prefix = format.symbolPosition === 'prefix';
  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      <Pressable
        style={[StyleSheet.absoluteFill, styles.backdrop]}
        accessibilityLabel={labels.done}
        onPress={onClose}
      />
      <View style={styles.end} pointerEvents="box-none">
        <TwView
          accessibilityViewIsModal
          className="gap-3 rounded-t-[28px] bg-popover px-4 pt-4"
          style={{ paddingBottom: Math.max(16, insets.bottom) }}
        >
          {/* The operation and its result as you type. */}
          <TwView
            className="min-h-16 items-end justify-end px-2"
            accessibilityLiveRegion="polite"
          >
            <Text numberOfLines={1} className="text-sm text-on-surface-variant">
              {hasOperation(expression)
                ? expressionText(expression, format)
                : ' '}
            </Text>
            <Text
              weight="bold"
              numberOfLines={1}
              adjustsFontSizeToFit
              className={cn(
                'text-[32px]',
                invalid ? 'text-expense' : 'text-on-background',
              )}
              style={{ lineHeight: 40, fontVariant: ['tabular-nums'] }}
            >
              {invalid
                ? labels.invalid
                : `${prefix ? format.symbol : ''}${formatMoneyText(
                    result === null ? '0' : amountText(result),
                    format,
                  )}${prefix ? '' : ` ${format.symbol}`}`}
            </Text>
          </TwView>
          <Keypad
            decimalSeparator={format.decimalSeparator}
            allowDecimals={format.decimals > 0}
            labels={labels}
            onKey={onKey}
            onDone={onDone}
          />
        </TwView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0, 0, 0, 0.15)' },
  end: { flex: 1, justifyContent: 'flex-end' },
});
