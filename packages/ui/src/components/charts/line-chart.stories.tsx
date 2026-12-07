import type { Meta, StoryObj } from '@storybook/react-vite';

import { LineChart } from './line-chart';

const months = [
  '2026-12',
  '2027-01',
  '2027-02',
  '2027-03',
  '2027-04',
  '2027-05',
  '2027-06',
  '2027-07',
];
const money = (n: number) =>
  `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;

const meta = {
  title: 'Charts/LineChart',
  component: LineChart,
  args: {
    formatX: (x: string) => x.slice(2),
    formatY: money,
    title: 'Cómo baja tu deuda',
    seeTableLabel: 'Ver como tabla',
    series: [],
  },
  decorators: [
    (Story) => (
      <div className="max-w-xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LineChart>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Payoff: Story = {
  args: {
    series: [
      {
        key: 'current',
        label: 'Como vas',
        color: 'var(--chart-1)',
        points: months.map((x, i) => ({ x, y: 60000 - i * 6000 })),
      },
      {
        key: 'extra',
        label: 'Con pago extra',
        color: 'var(--chart-2)',
        points: months.map((x, i) => ({
          x,
          y: Math.max(0, 60000 - i * 9000),
        })),
      },
    ],
    markers: [{ x: '2027-06', label: 'Sin deudas' }],
  },
};

export const BelowZero: Story = {
  args: {
    title: 'Tu saldo en los próximos días',
    zeroLine: true,
    formatX: (x: string) => x.slice(5),
    series: [
      {
        key: 'balance',
        label: 'Saldo',
        color: 'var(--chart-1)',
        points: [
          { x: '2026-12-07', y: 4200 },
          { x: '2026-12-10', y: 1800 },
          { x: '2026-12-14', y: -900 },
          { x: '2026-12-15', y: 12000 },
          { x: '2026-12-20', y: 9500 },
        ],
      },
    ],
    markers: [{ x: '2026-12-15', label: 'Ingreso' }],
  },
};
