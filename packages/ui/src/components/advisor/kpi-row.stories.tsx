import type { Meta, StoryObj } from '@storybook/react-vite';

import { KpiRow } from './kpi-row';

const meta = {
  title: 'Advisor/KpiRow',
  component: KpiRow,
  decorators: [
    (Story) => (
      <div className="max-w-xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof KpiRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CashFlow: Story = {
  args: {
    items: [
      { label: 'Ingresos', value: '$42,000', tone: 'positive' },
      { label: 'Gastos', value: '$36,950', tone: 'negative' },
      { label: 'Te queda', value: '$5,050', hint: 'Tasa de ahorro 12%' },
      { label: 'Meses cubiertos', value: '1.4 meses', tone: 'warning' },
    ],
  },
};

export const Two: Story = {
  args: {
    items: [
      { label: 'Deuda total', value: '$128,400' },
      { label: 'Pagos al mes', value: '$9,200', tone: 'warning' },
    ],
  },
};
