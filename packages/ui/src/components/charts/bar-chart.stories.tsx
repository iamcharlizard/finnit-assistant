import type { Meta, StoryObj } from '@storybook/react-vite';

import { BarChart } from './bar-chart';

const money = (n: number) =>
  `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;

const meta = {
  title: 'Charts/BarChart',
  component: BarChart,
  args: {
    formatY: money,
    title: 'Ingresos y gastos',
    seeTableLabel: 'Ver como tabla',
    points: [],
    series: [],
  },
  decorators: [
    (Story) => (
      <div className="max-w-xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BarChart>;

export default meta;
type Story = StoryObj<typeof meta>;

const months = ['Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export const Grouped: Story = {
  args: {
    series: [
      { key: 'income', label: 'Ingresos', color: 'var(--chart-1)' },
      { key: 'expenses', label: 'Gastos', color: 'var(--chart-2)' },
    ],
    points: months.map((label, i) => ({
      key: label,
      label,
      values: {
        income: 40000 + i * 800,
        expenses: 34000 + ((i * 3700) % 9000),
      },
    })),
  },
};

export const Stacked: Story = {
  args: {
    stacked: true,
    series: [
      { key: 'food', label: 'Comida', color: 'var(--chart-1)' },
      { key: 'home', label: 'Casa', color: 'var(--chart-2)' },
      { key: 'fun', label: 'Diversión', color: 'var(--chart-3)' },
    ],
    points: months.map((label, i) => ({
      key: label,
      label,
      values: {
        food: 6000 + i * 200,
        home: 12000,
        fun: 2000 + ((i * 900) % 3000),
      },
    })),
  },
};

export const WithNegatives: Story = {
  args: {
    series: [{ key: 'net', label: 'Te queda', color: 'var(--chart-1)' }],
    points: months.map((label, i) => ({
      key: label,
      label,
      values: { net: [3000, -1200, 4500, 800, -2500, 5200][i]! },
    })),
  },
};
