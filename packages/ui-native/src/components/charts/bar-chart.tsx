import * as React from 'react';
import Svg, { Line, Rect } from 'react-native-svg';

import { cn } from '../../lib/utils';
import { TwPressable, TwView } from '../../lib/tw';
import { useColor, useToken } from '../../theme/theme-root';
import { Text } from '../ui/text';

interface BarPoint {
  key: string;
  label: string;
  values: Record<string, number>;
}

interface BarSeries {
  key: string;
  label: string;
  /** A chart token (`var(--chart-1)`) or a color. */
  color: string;
}

interface BarChartProps {
  points: BarPoint[];
  series: BarSeries[];
  /** One bar per point with the series on top of each other; else side by side. */
  stacked?: boolean;
  formatY: (n: number) => string;
  height?: number;
  className?: string;
  /** Amounts hidden ("Ocultar montos"): no range or values, only the shape. */
  masked?: boolean;
}

const PAD = 6;
const GAP = 8;
const tabular = { fontVariant: ['tabular-nums' as const] };

/** The value range the bars need (0 always inside it). */
function rangeOf(points: BarPoint[], series: BarSeries[], stacked: boolean): [number, number] {
  let min = 0;
  let max = 0;
  for (const p of points) {
    const values = series.map((s) => p.values[s.key] ?? 0);
    if (stacked) {
      max = Math.max(max, values.filter((v) => v > 0).reduce((a, b) => a + b, 0));
      min = Math.min(min, values.filter((v) => v < 0).reduce((a, b) => a + b, 0));
    } else {
      max = Math.max(max, ...values);
      min = Math.min(min, ...values);
    }
  }
  return max === min ? [0, 1] : [min, max];
}

/**
 * Bars per period or category (@finnit/ui's BarChart): grouped or stacked
 * series, negatives below the zero line, and a tap on a bar shows its
 * numbers underneath.
 */
function BarChart({ points, series, stacked = false, formatY, height = 180, className, masked = false }: BarChartProps) {
  const color = useColor();
  const outline = useToken('--outline');
  const [width, setWidth] = React.useState(0);
  const [active, setActive] = React.useState<string | null>(null);
  if (points.length === 0 || series.length === 0) return null;

  const [min, max] = rangeOf(points, series, stacked);
  const yAt = (v: number) => PAD + (1 - (v - min) / (max - min)) * (height - 2 * PAD);
  const zero = yAt(0);
  const slot = width / points.length;
  const barArea = Math.max(2, slot - GAP);
  const chosen = points.find((p) => p.key === active);
  const describe = (p: BarPoint) =>
    masked ? p.label : `${p.label}: ${series.map((s) => `${s.label} ${formatY(p.values[s.key] ?? 0)}`).join(', ')}`;

  const rects = points.flatMap((p, i) => {
    const left = i * slot + GAP / 2;
    const faded = active && active !== p.key ? 0.4 : 1;
    if (stacked) {
      let up = 0;
      let down = 0;
      return series.map((s) => {
        const v = p.values[s.key] ?? 0;
        const from = v >= 0 ? up : down;
        const to = from + v;
        if (v >= 0) up = to;
        else down = to;
        const y = Math.min(yAt(from), yAt(to));
        return (
          <Rect key={`${p.key}-${s.key}`} x={left} y={y} width={barArea} height={Math.abs(yAt(to) - yAt(from))} fill={color(s.color)} opacity={faded} />
        );
      });
    }
    const each = barArea / series.length;
    return series.map((s, j) => {
      const v = p.values[s.key] ?? 0;
      return (
        <Rect
          key={`${p.key}-${s.key}`}
          x={left + j * each}
          y={Math.min(zero, yAt(v))}
          width={Math.max(1, each - (series.length > 1 ? 2 : 0))}
          height={Math.abs(yAt(v) - zero)}
          rx={2}
          fill={color(s.color)}
          opacity={faded}
        />
      );
    });
  });

  return (
    <TwView className={cn('gap-2', className)}>
      {series.length > 1 ? (
        <TwView className="flex-row flex-wrap gap-3" importantForAccessibility="no-hide-descendants">
          {series.map((s) => (
            <TwView key={s.key} className="flex-row items-center gap-1">
              <TwView className="size-2 rounded-full" style={{ backgroundColor: color(s.color) }} />
              <Text className="text-[11px] text-on-surface-variant">{s.label}</Text>
            </TwView>
          ))}
        </TwView>
      ) : null}
      {masked ? null : (
        <Text className="text-[11px] text-on-surface-variant" style={tabular} importantForAccessibility="no">
          {formatY(max)}
        </Text>
      )}
      <TwView onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height }}>
        {width > 0 ? (
          <Svg width={width} height={height} style={{ position: 'absolute' }}>
            {rects}
            <Line x1={0} x2={width} y1={zero} y2={zero} stroke={outline} />
          </Svg>
        ) : null}
        <TwView className="absolute inset-0 flex-row">
          {points.map((p) => (
            <TwPressable
              key={p.key}
              accessibilityRole="button"
              accessibilityLabel={describe(p)}
              accessibilityState={{ selected: active === p.key }}
              onPress={() => setActive((current) => (current === p.key ? null : p.key))}
              className="h-full flex-1"
            />
          ))}
        </TwView>
      </TwView>
      {min < 0 && !masked ? (
        <Text className="text-[11px] text-on-surface-variant" style={tabular} importantForAccessibility="no">
          {formatY(min)}
        </Text>
      ) : null}
      <TwView className="flex-row" importantForAccessibility="no-hide-descendants">
        {points.map((p) => (
          <Text key={p.key} numberOfLines={1} className="flex-1 px-0.5 text-center text-[10px] text-on-surface-variant">
            {p.label}
          </Text>
        ))}
      </TwView>
      {chosen ? (
        <TwView className="gap-1 rounded-input bg-track p-3">
          <Text weight="bold" className="text-xs">
            {chosen.label}
          </Text>
          {series.map((s) => (
            <TwView key={s.key} className="flex-row items-center gap-2">
              <TwView className="size-2 rounded-full" style={{ backgroundColor: color(s.color) }} />
              <Text className="flex-1 text-xs text-on-surface-variant">{s.label}</Text>
              {masked ? null : (
                <Text weight="medium" className="text-xs" style={tabular}>
                  {formatY(chosen.values[s.key] ?? 0)}
                </Text>
              )}
            </TwView>
          ))}
        </TwView>
      ) : null}
    </TwView>
  );
}

export { BarChart, type BarChartProps, type BarPoint, type BarSeries };
