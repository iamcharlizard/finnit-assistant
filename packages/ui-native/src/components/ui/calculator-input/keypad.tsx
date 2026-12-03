import * as React from 'react';
import { Delete } from 'lucide-react-native';

import type { CalcKey, CalcOperator } from '@finnit/core/finance/calculator';

import { cn } from '../../../lib/utils';
import { TwPressable, TwView } from '../../../lib/tw';
import { Icon } from '../icon';
import { Text } from '../text';
import { GLYPH, type CalculatorLabels } from './calculator-text';

type KeySpec =
  | { key: CalcKey; text?: string; label?: string; tone?: 'operator' | 'plain' }
  | { done: true };

/** The calculator keys: digits, + − × ÷, C, = and "Done". */
export function Keypad({
  decimalSeparator,
  allowDecimals,
  labels,
  onKey,
  onDone,
}: {
  decimalSeparator: string;
  allowDecimals: boolean;
  labels: CalculatorLabels;
  onKey: (key: CalcKey) => void;
  onDone: () => void;
}) {
  const op = (key: CalcOperator, label: string): KeySpec => ({
    key,
    text: GLYPH[key],
    label,
    tone: 'operator',
  });
  const rows: KeySpec[][] = [
    [{ key: '7' }, { key: '8' }, { key: '9' }, op('/', labels.divide)],
    [{ key: '4' }, { key: '5' }, { key: '6' }, op('*', labels.times)],
    [{ key: '1' }, { key: '2' }, { key: '3' }, op('-', labels.minus)],
    [
      { key: '.', text: decimalSeparator, label: labels.decimal },
      { key: '0' },
      { key: 'back', label: labels.backspace },
      op('+', labels.plus),
    ],
    [
      { key: 'clear', text: 'C', label: labels.clear, tone: 'operator' },
      { key: '=', text: '=', label: labels.equals, tone: 'operator' },
      { done: true },
    ],
  ];
  return (
    <TwView className="gap-2">
      {rows.map((row, r) => (
        <TwView key={r} className="flex-row gap-2">
          {row.map((spec) => {
            if ('done' in spec) {
              return (
                <TwPressable
                  key="done"
                  accessibilityRole="button"
                  accessibilityLabel={labels.done}
                  onPress={onDone}
                  className="h-14 flex-[2] items-center justify-center rounded-2xl bg-primary active:opacity-80"
                >
                  <Text
                    weight="bold"
                    className="text-base text-primary-foreground"
                  >
                    {labels.done}
                  </Text>
                </TwPressable>
              );
            }
            const disabled = spec.key === '.' && !allowDecimals;
            return (
              <TwPressable
                key={spec.key}
                accessibilityRole="button"
                accessibilityLabel={spec.label ?? spec.text ?? spec.key}
                disabled={disabled}
                onPress={() => onKey(spec.key)}
                className={cn(
                  'h-14 flex-1 items-center justify-center rounded-2xl active:opacity-70',
                  spec.tone === 'operator' ? 'bg-primary-15' : 'bg-track',
                  disabled && 'opacity-30',
                )}
              >
                {spec.key === 'back' ? (
                  <Icon icon={Delete} size={24} color="--on-background" />
                ) : (
                  <Text
                    weight={spec.tone === 'operator' ? 'bold' : 'medium'}
                    className={cn(
                      'text-[24px]',
                      spec.tone === 'operator'
                        ? 'text-brand-ink'
                        : 'text-on-background',
                    )}
                    style={{ lineHeight: 30 }}
                  >
                    {spec.text ?? spec.key}
                  </Text>
                )}
              </TwPressable>
            );
          })}
        </TwView>
      ))}
    </TwView>
  );
}
