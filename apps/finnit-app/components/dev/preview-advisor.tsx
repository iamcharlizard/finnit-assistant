import * as React from 'react';

import { ChatBubble } from '@finnit/ui-native/components/advisor/chat-bubble';
import { ChoiceChips } from '@finnit/ui-native/components/advisor/choice-chips';
import { KpiRow } from '@finnit/ui-native/components/advisor/kpi-row';
import { SimpleTable } from '@finnit/ui-native/components/advisor/simple-table';
import { BarChart } from '@finnit/ui-native/components/charts/bar-chart';
import { LineChart } from '@finnit/ui-native/components/charts/line-chart';
import { LabelSm } from '@finnit/ui-native/components/ui/typography';

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const MONTHS = ['Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

/** Development only: the theme preview's Asesor section (the advisor's shared components). */
export function PreviewAdvisor() {
  const [picked, setPicked] = React.useState<string[]>(['rarely']);
  return (
    <>
      <LabelSm>Asesor</LabelSm>
      <ChatBubble role="user">¿Cómo salgo más rápido de mis deudas?</ChatBubble>
      <ChatBubble role="assistant">
        <KpiRow
          items={[
            { label: 'Ingresos', value: '$32,400', tone: 'positive' },
            { label: 'Gastos', value: '$29,950', tone: 'negative' },
            { label: 'Te queda', value: '$2,450', tone: 'warning', hint: '7.5% de tus ingresos' },
          ]}
        />
      </ChatBubble>
      <ChoiceChips
        options={[
          { id: 'yes', label: 'Sí' },
          { id: 'rarely', label: 'Casi no' },
          { id: 'no', label: 'No' },
        ]}
        selected={picked}
        onChange={setPicked}
      />
      <SimpleTable
        columns={[
          { key: 'name', label: 'Nombre' },
          { key: 'balance', label: 'Saldo', align: 'right' },
          { key: 'rate', label: 'Tasa', align: 'right' },
          { key: 'payment', label: 'Pago mínimo', align: 'right' },
        ]}
        rows={[
          { id: '1', cells: { name: 'Tarjeta Nu', balance: '$12,300', rate: '62%', payment: '$1,100' }, tone: 'negative' },
          { id: '2', cells: { name: 'Préstamo auto', balance: '$84,000', rate: '14%', payment: '$4,200' } },
        ]}
        totals={{ name: 'Total', balance: '$96,300', rate: '', payment: '$5,300' }}
      />
      <LineChart
        series={[
          { key: 'a', label: 'Avalancha', color: 'var(--chart-1)', points: MONTHS.map((x, i) => ({ x, y: 96000 - i * 9000 })) },
          { key: 'b', label: 'Bola de nieve', color: 'var(--chart-2)', points: MONTHS.map((x, i) => ({ x, y: 96000 - i * 7500 })) },
        ]}
        formatX={(x) => x}
        formatY={money}
        markers={[{ x: 'Oct', label: 'Pagas la Nu' }]}
      />
      <BarChart
        points={MONTHS.map((label, i) => ({ key: label, label, values: { in: 30000 + i * 500, out: 28000 + (i % 3) * 2500 } }))}
        series={[
          { key: 'in', label: 'Ingresos', color: 'var(--chart-1)' },
          { key: 'out', label: 'Gastos', color: 'var(--chart-2)' },
        ]}
        formatY={money}
      />
    </>
  );
}
