import * as React from 'react';
import type { GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { cn } from '../../lib/utils';
import { TwView } from '../../lib/tw';
import { useColor, useToken } from '../../theme/theme-root';
import { Text } from '../ui/text';

interface LineSeries {
  key: string;
  label: string;
  /** A chart token (`var(--chart-1)`) or a color. */
  color: string;
  points: { x: string; y: number }[];
}

interface LineChartProps {
  series: LineSeries[];
  formatX: (x: string) => string;
  formatY: (n: number) => string;
  /** A line at 0 (balances that may go below it). */
  zeroLine?: boolean;
  /** Moments to point out ("Terminas de pagar"). */
  markers?: { x: string; label: string }[];
  height?: number;
  className?: string;
  /** Amounts hidden ("Ocultar montos"): no range or values, only the shape. */
  masked?: boolean;
}

const PAD = 10;
const tabular = { fontVariant: ['tabular-nums' as const] };

/** Every x of every series, in order of appearance. */
function xsOf(series: LineSeries[]): string[] {
  const seen = new Set<string>();
  for (const s of series) for (const p of s.points) seen.add(p.x);
  return [...seen];
}

/**
 * Lines over time (@finnit/ui's LineChart, generalized from the debts'
 * projection): a legend for several series, the range on the side, and a
 * touch and drag to read one moment's values (the web's crosshair).
 */
function LineChart({
  series,
  formatX,
  formatY,
  zeroLine = false,
  markers = [],
  height = 180,
  className,
  masked = false,
}: LineChartProps) {
  const color = useColor();
  const outline = useToken('--outline');
  const muted = useToken('--on-surface-variant');
  const [width, setWidth] = React.useState(0);
  const [active, setActive] = React.useState<number | null>(null);
  const xs = xsOf(series);
  if (xs.length === 0) return null;

  const values = series.flatMap((s) => s.points.map((p) => p.y));
  let min = Math.min(...values, zeroLine ? 0 : Infinity);
  let max = Math.max(...values, zeroLine ? 0 : -Infinity);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const step = xs.length > 1 ? width / (xs.length - 1) : 0;
  const xAt = (i: number) => (xs.length > 1 ? i * step : width / 2);
  const yAt = (v: number) => PAD + (1 - (v - min) / (max - min)) * (height - 2 * PAD);
  const index = new Map(xs.map((x, i) => [x, i]));
  const pathOf = (s: LineSeries) =>
    s.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(index.get(p.x)!).toFixed(2)},${yAt(p.y).toFixed(2)}`).join(' ');
  const pick = (event: GestureResponderEvent) => {
    if (width <= 0) return;
    const ratio = event.nativeEvent.locationX / width;
    setActive(Math.min(xs.length - 1, Math.max(0, Math.round(ratio * (xs.length - 1)))));
  };
  const activeX = active !== null ? xs[active]! : null;
  const first = xs[0]!;
  const last = xs[xs.length - 1]!;
  const summary = series
    .map((s) => {
      const a = s.points[0];
      const b = s.points[s.points.length - 1];
      return a && b && !masked ? `${s.label}: ${formatX(a.x)} ${formatY(a.y)}, ${formatX(b.x)} ${formatY(b.y)}` : s.label;
    })
    .join('. ');

  return (
    <TwView className={cn('gap-2', className)}>
      {series.length > 1 ? (
        <TwView className="flex-row flex-wrap gap-3" importantForAccessibility="no-hide-descendants">
          {series.map((s) => (
            <TwView key={s.key} className="flex-row items-center gap-1">
              <TwView className="h-0.5 w-3 rounded-full" style={{ backgroundColor: color(s.color) }} />
              <Text className="text-[11px] text-on-surface-variant">{s.label}</Text>
            </TwView>
          ))}
        </TwView>
      ) : null}
      <TwView className="min-h-5 flex-row flex-wrap items-baseline gap-x-3">
        {activeX !== null ? (
          <>
            <Text className="text-xs text-on-surface-variant">{formatX(activeX)}</Text>
            {series.map((s) => {
              const point = s.points.find((p) => p.x === activeX);
              return point && !masked ? (
                <Text key={s.key} weight="bold" className="text-xs" style={[tabular, { color: color(s.color) }]}>
                  {series.length > 1 ? `${s.label}: ` : ''}
                  {formatY(point.y)}
                </Text>
              ) : null;
            })}
          </>
        ) : masked ? null : (
          <Text className="text-[11px] text-on-surface-variant" style={tabular}>
            {`${formatY(min)} – ${formatY(max)}`}
          </Text>
        )}
      </TwView>
      <TwView
        accessible
        accessibilityRole="image"
        accessibilityLabel={summary}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
        onResponderRelease={() => setActive(null)}
        onResponderTerminate={() => setActive(null)}
        style={{ height }}
      >
        {width > 0 ? (
          <Svg width={width} height={height}>
            <Line x1={0} x2={width} y1={height - PAD} y2={height - PAD} stroke={outline} />
            {zeroLine && min < 0 && max > 0 ? (
              <Line x1={0} x2={width} y1={yAt(0)} y2={yAt(0)} stroke={muted} strokeDasharray="4 4" strokeOpacity={0.6} />
            ) : null}
            {markers.map((marker) => {
              const i = index.get(marker.x);
              if (i === undefined) return null;
              const x = xAt(i);
              return (
                <React.Fragment key={`${marker.x}-${marker.label}`}>
                  <Line x1={x} x2={x} y1={PAD} y2={height - PAD} stroke={muted} strokeDasharray="2 3" />
                  <SvgText
                    x={Math.min(Math.max(x, 4), width - 4)}
                    y={PAD + 2}
                    fontSize={10}
                    fill={muted}
                    textAnchor={x > width / 2 ? 'end' : 'start'}
                  >
                    {marker.label}
                  </SvgText>
                </React.Fragment>
              );
            })}
            {series.map((s) => (
              <Path key={s.key} d={pathOf(s)} fill="none" stroke={color(s.color)} strokeWidth={2} strokeLinejoin="round" />
            ))}
            {active !== null ? (
              <>
                <Line x1={xAt(active)} x2={xAt(active)} y1={PAD} y2={height - PAD} stroke={muted} strokeDasharray="3 3" />
                {series.map((s) => {
                  const point = s.points.find((p) => p.x === activeX);
                  return point ? <Circle key={s.key} cx={xAt(active)} cy={yAt(point.y)} r={4} fill={color(s.color)} /> : null;
                })}
              </>
            ) : null}
          </Svg>
        ) : null}
      </TwView>
      <TwView className="flex-row justify-between" importantForAccessibility="no-hide-descendants">
        <Text className="text-[10px] text-on-surface-variant">{formatX(first)}</Text>
        {xs.length > 2 ? (
          <Text className="text-[10px] text-on-surface-variant">{formatX(xs[Math.floor((xs.length - 1) / 2)]!)}</Text>
        ) : null}
        {xs.length > 1 ? <Text className="text-[10px] text-on-surface-variant">{formatX(last)}</Text> : null}
      </TwView>
    </TwView>
  );
}

export { LineChart, type LineChartProps, type LineSeries };
