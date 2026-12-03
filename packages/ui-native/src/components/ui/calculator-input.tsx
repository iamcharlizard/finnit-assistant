import * as React from 'react';

import {
  evaluateCalc,
  expressionFromAmount,
  pressCalcKey,
  type CalcKey,
} from '@finnit/core/finance/calculator';
import {
  completeMoneyValue,
  formatMoneyText,
  normalizeMoneyValue,
} from '@finnit/core/format/money-format';

import { cn } from '../../lib/utils';
import { TwPressable, TwView } from '../../lib/tw';
import { CalculatorSheet } from './calculator-input/calculator-sheet';
import {
  DEFAULT_LABELS,
  committedValue,
  expressionText,
  type CalculatorLabels,
} from './calculator-input/calculator-text';
import { Field } from './field';
import { useMoneyFormat } from './money-input';
import { Text } from './text';

export type { CalculatorLabels };

interface CalculatorInputProps {
  label?: string;
  error?: string;
  /** Raw value: digits and "." for cents ("1250.50"); "" when empty. */
  value: string;
  onValueChange: (value: string) => void;
  /** Currency of the amount when it isn't the format's (e.g. an account in USD). */
  currency?: string;
  placeholder?: string;
  /** Open the keypad as soon as it shows (like autoFocus). */
  autoOpen?: boolean;
  /** After "Done" closed the keypad with an amount: e.g. go to the next field. */
  onDone?: () => void;
  /** On every key: e.g. a light haptic. */
  onKeyPress?: () => void;
  labels?: Partial<CalculatorLabels>;
  disabled?: boolean;
  className?: string;
}

/**
 * An amount typed on its own calculator keypad instead of the system
 * keyboard: digits, + − × ÷ and =, with the result shown as you type.
 * "Done" (or a tap outside) keeps the result; the value stays raw
 * ("1250.50") like MoneyInput's.
 */
function CalculatorInput({
  label,
  error,
  value,
  onValueChange,
  currency,
  placeholder,
  autoOpen,
  onDone,
  onKeyPress,
  labels: labelsProp,
  disabled,
  className,
}: CalculatorInputProps) {
  const labels = { ...DEFAULT_LABELS, ...labelsProp };
  const format = useMoneyFormat(currency);
  const [open, setOpen] = React.useState(false);
  const [expression, setExpression] = React.useState('');
  const doneRef = React.useRef(false);

  const show = React.useCallback(() => {
    if (disabled) return;
    setExpression(expressionFromAmount(value));
    setOpen(true);
  }, [disabled, value]);

  // Opens once, after the screen has settled (a modal can't show mid-transition).
  const autoOpened = React.useRef(false);
  React.useEffect(() => {
    if (!autoOpen || autoOpened.current) return;
    autoOpened.current = true;
    const timer = setTimeout(show, 350);
    return () => clearTimeout(timer);
  }, [autoOpen, show]);

  const result = evaluateCalc(expression);
  const invalid = expression !== '' && result === null;

  /** Keeps the result (or clears the amount) and closes; an invalid operation keeps the old value. */
  function close(done: boolean) {
    if (expression === '') onValueChange('');
    else if (result !== null) onValueChange(committedValue(result, format));
    doneRef.current = done && expression !== '' && result !== null;
    setOpen(false);
  }

  function press(key: CalcKey) {
    onKeyPress?.();
    setExpression((current) => pressCalcKey(current, key));
  }

  const prefix = format.symbolPosition === 'prefix';
  const shown = open
    ? expressionText(expression, format)
    : formatMoneyText(normalizeMoneyValue(value, format.decimals), format);
  const placeholderText =
    placeholder ??
    formatMoneyText(completeMoneyValue('0', format.decimals), format);
  const symbol = (
    <Text
      importantForAccessibility="no"
      className="text-title-lg text-on-surface-variant"
    >
      {format.symbol}
    </Text>
  );

  return (
    <Field label={label} error={error}>
      <TwPressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: shown || placeholderText }}
        accessibilityHint={error ?? labels.open}
        disabled={disabled}
        onPress={show}
        className={cn(
          'min-h-14 flex-row items-center gap-2 rounded-input border border-input bg-surface px-4',
          open && 'border-ring',
          error && 'border-expense',
          disabled && 'opacity-50',
          className,
        )}
      >
        {prefix ? symbol : null}
        <Text
          weight="bold"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          className={cn(
            'min-w-0 flex-1 text-[22px]',
            shown ? 'text-on-background' : 'text-on-surface-variant-60',
          )}
          style={{ lineHeight: 30, fontVariant: ['tabular-nums'] }}
        >
          {shown || placeholderText}
        </Text>
        {!prefix ? symbol : null}
        <TwView className="rounded-chip bg-track px-2 py-1">
          <Text weight="medium" className="text-xs text-on-surface-variant">
            {format.currency}
          </Text>
        </TwView>
      </TwPressable>

      <CalculatorSheet
        open={open}
        expression={expression}
        result={result}
        invalid={invalid}
        format={format}
        labels={labels}
        onKey={press}
        onDone={() => {
          onKeyPress?.();
          if (!invalid) close(true);
        }}
        onClose={() => close(false)}
        onDismiss={() => {
          if (doneRef.current) onDone?.();
          doneRef.current = false;
        }}
      />
    </Field>
  );
}

export { CalculatorInput, type CalculatorInputProps };
