import {
  amountText,
  calcTokens,
  type CalcOperator,
} from '@finnit/core/finance/calculator';
import {
  completeMoneyValue,
  formatMoneyText,
  normalizeMoneyValue,
  type MoneyFormat,
} from '@finnit/core/format/money-format';

export interface CalculatorLabels {
  /** Hint of the field: what a tap does. */
  open: string;
  done: string;
  clear: string;
  backspace: string;
  plus: string;
  minus: string;
  times: string;
  divide: string;
  equals: string;
  decimal: string;
  /** Below the result when the operation has no amount (÷ 0, below zero). */
  invalid: string;
}

export const DEFAULT_LABELS: CalculatorLabels = {
  open: 'Open the calculator',
  done: 'Done',
  clear: 'Clear',
  backspace: 'Delete',
  plus: 'Plus',
  minus: 'Minus',
  times: 'Times',
  divide: 'Divided by',
  equals: 'Equals',
  decimal: 'Decimal point',
  invalid: 'Check the operation',
};

export const GLYPH: Record<CalcOperator, string> = {
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
};

/** "1250.5+3*2" → "1,250.5 + 3 × 2", in the country's format. */
export function expressionText(
  expression: string,
  format: MoneyFormat,
): string {
  return calcTokens(expression)
    .map((token) =>
      token.kind === 'number'
        ? formatMoneyText(token.text, format)
        : ` ${GLYPH[token.operator]} `,
    )
    .join('');
}

/** A result as the form's raw value, with the currency's cents ("190" → "190.00"). */
export function committedValue(result: number, format: MoneyFormat): string {
  const rounded = format.decimals === 0 ? Math.round(result) : result;
  return completeMoneyValue(
    normalizeMoneyValue(amountText(rounded), format.decimals),
    format.decimals,
  );
}
