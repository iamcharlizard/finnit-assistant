'use client';

import { useTranslations } from 'next-intl';

import { BarChart } from '@finnit/ui/components/charts/bar-chart';
import { LineChart } from '@finnit/ui/components/charts/line-chart';

import { DonutChart } from '@/components/charts/donut-chart';
import type { BarsView, DonutView, LineView } from '@finnit/core/advisor/view';

/** Bars, lines or the donut; larger full screen. */
export function ChartBlock({
  view,
  full,
}: {
  view: BarsView | LineView | DonutView;
  full: boolean;
}) {
  const t = useTranslations('advisor.blocks');
  const title = view.title ?? '';
  switch (view.kind) {
    case 'bars':
      return (
        <BarChart
          points={view.points}
          series={view.series}
          stacked={view.stacked}
          formatY={view.formatY}
          masked={view.masked}
          height={full ? 320 : 192}
          title={title}
          seeTableLabel={t('seeTable')}
        />
      );
    case 'line':
      return (
        <LineChart
          series={view.series}
          formatX={view.formatX}
          formatY={view.formatY}
          masked={view.masked}
          zeroLine={view.zeroLine}
          markers={view.markers}
          height={full ? 340 : 200}
          title={title}
          seeTableLabel={t('seeTable')}
        />
      );
    case 'donut':
      return (
        <DonutChart
          title={title}
          slices={view.slices}
          centerLabel={t('total')}
          centerValue={view.total}
          labels={{
            count: () => '',
            column: t('item'),
            total: t('total'),
            seeTable: t('seeTable'),
            empty: t('empty'),
          }}
        />
      );
  }
}
