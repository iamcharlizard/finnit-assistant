import { useTranslations } from 'use-intl';

import type { BarsView, DonutView, LineView } from '@finnit/core/advisor/view';
import { BarChart } from '@finnit/ui-native/components/charts/bar-chart';
import { LineChart } from '@finnit/ui-native/components/charts/line-chart';

import { DonutChart } from '@/components/charts/donut-chart';

/** Charts get taller full screen. */
const height = (full: boolean) => (full ? 260 : 170);

export function BarsBlockView({ view, full }: { view: BarsView; full: boolean }) {
  return (
    <BarChart
      points={view.points}
      series={view.series}
      stacked={view.stacked}
      formatY={view.formatY}
      masked={view.masked}
      height={height(full)}
    />
  );
}

export function LineBlockView({ view, full }: { view: LineView; full: boolean }) {
  return (
    <LineChart
      series={view.series}
      formatX={view.formatX}
      formatY={view.formatY}
      masked={view.masked}
      zeroLine={view.zeroLine}
      markers={view.markers}
      height={height(full)}
    />
  );
}

/** The app's donut (slices from core's `pieSlices`, masked with "Ocultar montos"). */
export function DonutBlockView({ view }: { view: DonutView }) {
  const t = useTranslations();
  return (
    <DonutChart
      plain
      title={view.title ?? ''}
      slices={view.slices}
      centerLabel={t('advisor.blocks.total')}
      centerValue={view.total}
      emptyLabel={t('advisor.blocks.empty')}
    />
  );
}
